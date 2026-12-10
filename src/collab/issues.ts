import * as Y from "yjs";
import { DEFAULT_SUMMARY, IssueSummary } from "./types";
import type { IssueLabelId, IssuePriorityId, IssueProgressId } from "@/config";

export const INDEX_ROOM = "index";
export const ISSUE_ROOM_PREFIX = "issue:";

export function getIssueRoomName(issueId: string) {
  return `${ISSUE_ROOM_PREFIX}${issueId}`;
}

export function isIssueRoom(room: string) {
  return room.startsWith(ISSUE_ROOM_PREFIX);
}

export function issueIdFromRoom(room: string) {
  return room.slice(ISSUE_ROOM_PREFIX.length);
}

export function getIssuesMap(doc: Y.Doc) {
  return doc.getMap<Y.Map<unknown>>("issues");
}

export function readSummaries(doc: Y.Doc | null): IssueSummary[] {
  if (!doc) return [];
  const map = getIssuesMap(doc);
  const out: IssueSummary[] = [];

  map.forEach((entry, issueId) => {
    const get = <T>(key: string, fallback: T): T => {
      const value = entry.get(key);
      return (value === undefined ? fallback : value) as T;
    };

    out.push({
      issueId,
      title: get("title", DEFAULT_SUMMARY.title),
      progress: get<IssueProgressId>("progress", "none"),
      priority: get<IssuePriorityId>("priority", "none"),
      assignedTo: get("assignedTo", "none"),
      labels: get<IssueLabelId[]>("labels", []),
      createdAt: get("createdAt", Date.now()),
      updatedAt: get("updatedAt", Date.now()),
      attachmentCount: get("attachmentCount", 0),
      commentsCount: get("commentsCount", 0),
      lastCommentAuthor: get<string | undefined>("lastCommentAuthor", undefined),
      lastCommentAuthorName: get<string | undefined>(
        "lastCommentAuthorName",
        undefined
      ),
      lastCommentBody: get<string | undefined>("lastCommentBody", undefined),
      lastCommentAt: get<number | undefined>("lastCommentAt", undefined),
    });
  });

  return out.sort((a, b) => b.createdAt - a.createdAt);
}

export function ensureIssueEntry(
  doc: Y.Doc,
  issueId: string,
  patch: Partial<Omit<IssueSummary, "issueId">> = {}
) {
  const map = getIssuesMap(doc);
  if (map.has(issueId)) return;

  doc.transact(() => {
    const entry = new Y.Map<unknown>();
    map.set(issueId, entry);
    entry.set("title", patch.title ?? DEFAULT_SUMMARY.title);
    entry.set("progress", patch.progress ?? DEFAULT_SUMMARY.progress);
    entry.set("priority", patch.priority ?? DEFAULT_SUMMARY.priority);
    entry.set("assignedTo", patch.assignedTo ?? DEFAULT_SUMMARY.assignedTo);
    entry.set("labels", patch.labels ?? []);
    entry.set("createdAt", patch.createdAt ?? Date.now());
    entry.set("updatedAt", patch.updatedAt ?? Date.now());
    entry.set("attachmentCount", patch.attachmentCount ?? 0);
    entry.set("commentsCount", patch.commentsCount ?? 0);
    if (patch.lastCommentAuthor !== undefined) {
      entry.set("lastCommentAuthor", patch.lastCommentAuthor);
    }
    if (patch.lastCommentAuthorName !== undefined) {
      entry.set("lastCommentAuthorName", patch.lastCommentAuthorName);
    }
    if (patch.lastCommentBody !== undefined) {
      entry.set("lastCommentBody", patch.lastCommentBody);
    }
    if (patch.lastCommentAt !== undefined) {
      entry.set("lastCommentAt", patch.lastCommentAt);
    }
  });
}

export function updateSummary(
  doc: Y.Doc,
  issueId: string,
  patch: Partial<Omit<IssueSummary, "issueId">>
) {
  const map = getIssuesMap(doc);
  doc.transact(() => {
    let entry = map.get(issueId);
    if (!entry) {
      entry = new Y.Map<unknown>();
      map.set(issueId, entry);
    }
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) continue;
      entry.set(key, value);
    }
    entry.set("updatedAt", Date.now());
  });
}

export function deleteIssueFromIndex(doc: Y.Doc, issueId: string) {
  const map = getIssuesMap(doc);
  if (!map.has(issueId)) return;
  doc.transact(() => {
    map.delete(issueId);
  });
}
