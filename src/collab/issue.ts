import * as Y from "yjs";
import type { IssueLabelId, IssuePriorityId, IssueProgressId } from "@/config";
import type { Attachment, CommentItem } from "./types";

export type IssueState = {
  title: string;
  progress: IssueProgressId;
  priority: IssuePriorityId;
  assignedTo: string | "none";
  labels: IssueLabelId[];
  links: string[];
  attachments: Attachment[];
  comments: CommentItem[];
  exists: boolean;
  deleted: boolean;
};

function mapValue<T>(map: Y.Map<unknown>, key: string, fallback: T): T {
  const value = map.get(key);
  return (value === undefined ? fallback : value) as T;
}

export function readIssue(doc: Y.Doc | null): IssueState {
  if (!doc) {
    return {
      title: "",
      progress: "none",
      priority: "none",
      assignedTo: "none",
      labels: [],
      links: [],
      attachments: [],
      comments: [],
      exists: false,
      deleted: false,
    };
  }

  const meta = doc.getMap<unknown>("meta");
  const properties = doc.getMap<unknown>("properties");
  const labels = doc.getArray<IssueLabelId>("labels");
  const links = doc.getArray<string>("links");
  const attachments = doc.getArray<Attachment>("attachments");
  const comments = doc.getArray<CommentItem>("comments");

  return {
    title: mapValue(meta, "title", ""),
    progress: mapValue<IssueProgressId>(properties, "progress", "none"),
    priority: mapValue<IssuePriorityId>(properties, "priority", "none"),
    assignedTo: mapValue(properties, "assignedTo", "none"),
    labels: labels.toArray(),
    links: links.toArray(),
    attachments: attachments.toArray(),
    comments: comments.toArray(),
    exists: meta.size > 0 || properties.size > 0,
    deleted: meta.get("deleted") === true,
  };
}

/**
 * Lexical's CollaborationPlugin always binds to the `root` fragment, so the
 * issue body lives there rather than in a custom-named fragment.
 */
export function getContentFragment(doc: Y.Doc) {
  return doc.getXmlFragment("root");
}

export function initIssueDoc(
  doc: Y.Doc,
  patch: Partial<Pick<IssueState, "title" | "progress" | "priority" | "assignedTo" | "labels">> = {}
) {
  const meta = doc.getMap<unknown>("meta");
  if (meta.size > 0) return;

  doc.transact(() => {
    meta.set("title", patch.title ?? "Untitled issue");
    const properties = doc.getMap<unknown>("properties");
    properties.set("progress", patch.progress ?? "none");
    properties.set("priority", patch.priority ?? "none");
    properties.set("assignedTo", patch.assignedTo ?? "none");
    if (patch.labels?.length) {
      doc.getArray<IssueLabelId>("labels").insert(0, patch.labels);
    }
  });
}

export function setTitle(doc: Y.Doc, title: string) {
  doc.transact(() => {
    doc.getMap<unknown>("meta").set("title", title);
  });
}

export function setProperty(
  doc: Y.Doc,
  key: "progress" | "priority" | "assignedTo",
  value: string
) {
  doc.transact(() => {
    doc.getMap<unknown>("properties").set(key, value);
  });
}

export function toggleLabel(doc: Y.Doc, label: IssueLabelId) {
  const labels = doc.getArray<IssueLabelId>("labels");
  doc.transact(() => {
    const index = labels.toArray().indexOf(label);
    if (index >= 0) labels.delete(index, 1);
    else labels.push([label]);
  });
}

export function addLink(doc: Y.Doc, link: string) {
  const trimmed = link.trim();
  if (!trimmed) return;
  doc.transact(() => {
    const links = doc.getArray<string>("links");
    if (!links.toArray().includes(trimmed)) links.push([trimmed]);
  });
}

export function removeLink(doc: Y.Doc, link: string) {
  const links = doc.getArray<string>("links");
  doc.transact(() => {
    const index = links.toArray().indexOf(link);
    if (index >= 0) links.delete(index, 1);
  });
}

export function addAttachment(doc: Y.Doc, attachment: Attachment) {
  doc.transact(() => {
    doc.getArray<Attachment>("attachments").push([attachment]);
  });
}

export function removeAttachment(doc: Y.Doc, attachmentId: string) {
  const attachments = doc.getArray<Attachment>("attachments");
  doc.transact(() => {
    const index = attachments.toArray().findIndex((a) => a.id === attachmentId);
    if (index >= 0) attachments.delete(index, 1);
  });
}

export function addComment(doc: Y.Doc, comment: CommentItem) {
  doc.transact(() => {
    doc.getArray<CommentItem>("comments").push([comment]);
  });
}

export function removeComment(doc: Y.Doc, commentId: string) {
  const comments = doc.getArray<CommentItem>("comments");
  doc.transact(() => {
    const index = comments.toArray().findIndex((c) => c.id === commentId);
    if (index >= 0) comments.delete(index, 1);
    // drop replies as well
    comments
      .toArray()
      .forEach((c, i) => {
        if (c.parentId === commentId) comments.delete(i, 1);
      });
  });
}

export function updateComment(
  doc: Y.Doc,
  commentId: string,
  patch: Partial<CommentItem>
) {
  const comments = doc.getArray<CommentItem>("comments");
  doc.transact(() => {
    const list = comments.toArray();
    const index = list.findIndex((c) => c.id === commentId);
    if (index >= 0) comments.delete(index, 1);
    if (index >= 0) comments.insert(index, [{ ...list[index], ...patch }]);
  });
}
