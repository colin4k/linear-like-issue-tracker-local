import { NextRequest, NextResponse } from "next/server";
import { ISSUE_PROGRESS_IDS } from "@/config";
import { withCollabDoc } from "@/lib/server/collab";
import { assertMcpToken } from "@/lib/server/mcp-auth";
import {
  getDescriptionLayout,
  readDescriptionText,
  writeDescriptionText,
} from "@/lib/server/description";
import { syncIssueSummary } from "@/lib/server/summary-sync";
import { MAX_DESCRIPTION, MAX_TITLE, sanitizeLinks } from "@/lib/server/validate";
import { INDEX_ROOM, deleteIssueFromIndex, getIssueRoomName } from "@/collab/issues";
import { readIssue, setProperty, setTitle } from "@/collab/issue";
import type { IssueLabelId, IssuePriorityId, IssueProgressId } from "@/config";

const PROGRESS = new Set<string>(ISSUE_PROGRESS_IDS);
const PRIORITY = new Set(["none", "urgent", "high", "medium", "low"]);
const LABELS = new Set(["feature", "bug", "engineering", "design", "product"]);
const ISSUE_ID = /^[A-Za-z0-9_-]{1,64}$/;

type PatchBody = {
  title?: string;
  description?: string;
  progress?: string;
  priority?: string;
  assignedTo?: string;
  labels?: string[];
  links?: string[];
};

function bad(error: string, status = 400) {
  return NextResponse.json({ error }, { status });
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ issueId: string }> }
) {
  const denied = assertMcpToken(request);
  if (denied) return denied;

  const { issueId } = await context.params;
  if (!ISSUE_ID.test(issueId)) return bad("Invalid issueId");

  try {
    const state = await withCollabDoc(getIssueRoomName(issueId), (doc) => {
      const issue = readIssue(doc);
      return { ...issue, description: readDescriptionText(doc) };
    });

    if (!state.exists || state.deleted) {
      return NextResponse.json({ error: "Issue not found" }, { status: 404 });
    }

    return NextResponse.json({
      issueId,
      title: state.title,
      description: state.description,
      progress: state.progress,
      priority: state.priority,
      assignedTo: state.assignedTo,
      labels: state.labels,
      links: state.links,
      attachments: state.attachments,
      comments: state.comments
        .slice()
        .sort((a, b) => a.createdAt - b.createdAt),
      url: `/issue/${issueId}`,
    });
  } catch (error) {
    console.error("MCP get issue failed", error);
    return NextResponse.json(
      { error: "Could not reach the collaboration server" },
      { status: 502 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ issueId: string }> }
) {
  const denied = assertMcpToken(request);
  if (denied) return denied;

  const { issueId } = await context.params;
  if (!ISSUE_ID.test(issueId)) return bad("Invalid issueId");

  let body: PatchBody;
  try {
    body = (await request.json()) as PatchBody;
  } catch {
    return bad("Invalid JSON body");
  }

  if (body.progress !== undefined && !PROGRESS.has(body.progress)) {
    return bad(`Unknown progress "${body.progress}"`);
  }
  if (body.priority !== undefined && !PRIORITY.has(body.priority)) {
    return bad(`Unknown priority "${body.priority}"`);
  }
  for (const label of body.labels ?? []) {
    if (!LABELS.has(label)) return bad(`Unknown label "${label}"`);
  }

  if (body.title !== undefined) {
    const next = String(body.title).trim();
    if (!next) return bad("title cannot be empty");
    if (next.length > MAX_TITLE) return bad(`title is longer than ${MAX_TITLE} characters`);
    body.title = next;
  }
  if (body.description !== undefined) {
    if (typeof body.description !== "string") return bad("description must be a string");
    if (body.description.length > MAX_DESCRIPTION) {
      return bad(`description is longer than ${MAX_DESCRIPTION} characters; attach long content instead`);
    }
  }

  if (body.links === null) return bad("links must be an array of absolute http(s) URLs");
  const links = body.links !== undefined ? sanitizeLinks(body.links) : undefined;
  if (links === null) return bad("links must be absolute http(s) URLs");

  try {
    const updated = await withCollabDoc(getIssueRoomName(issueId), (doc) => {
      if (body.description !== undefined) {
        const layout = getDescriptionLayout(doc);
        if (layout !== "lexical") return { layoutError: layout } as const;
      }

      const current = readIssue(doc);
      if (!current.exists || current.deleted) return null;

      if (body.title !== undefined) setTitle(doc, body.title);
      if (body.description !== undefined) {
        writeDescriptionText(doc, body.description);
      }
      if (body.progress !== undefined) {
        setProperty(doc, "progress", body.progress as IssueProgressId);
      }
      if (body.priority !== undefined) {
        setProperty(doc, "priority", body.priority as IssuePriorityId);
      }
      if (body.assignedTo !== undefined) {
        setProperty(doc, "assignedTo", body.assignedTo);
      }
      if (body.labels !== undefined) {
        const labels = doc.getArray<IssueLabelId>("labels");
        doc.transact(() => {
          labels.delete(0, labels.length);
          const unique = Array.from(new Set(body.labels));
          if (unique.length) labels.insert(0, unique as IssueLabelId[]);
        });
      }
      if (links !== undefined) {
        const linksArray = doc.getArray<string>("links");
        doc.transact(() => {
          linksArray.delete(0, linksArray.length);
          if (links.length) linksArray.insert(0, links);
        });
      }

      return readIssue(doc);
    });

    if (updated && "layoutError" in updated) {
      return NextResponse.json(
        {
          error:
            updated.layoutError === "legacy"
              ? "Issue body uses the legacy layout and cannot be rewritten"
              : "Unsupported issue body layout",
        },
        { status: 409 }
      );
    }
    if (!updated) {
      return NextResponse.json({ error: "Issue not found" }, { status: 404 });
    }

    await syncIssueSummary(issueId);

    return NextResponse.json({
      issueId,
      title: updated.title,
      progress: updated.progress,
      priority: updated.priority,
      assignedTo: updated.assignedTo,
      labels: updated.labels,
      links: updated.links,
      url: `/issue/${issueId}`,
    });
  } catch (error) {
    console.error("MCP update issue failed", error);
    return NextResponse.json(
      { error: "Could not reach the collaboration server" },
      { status: 502 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ issueId: string }> }
) {
  const unauthorized = assertMcpToken(request);
  if (unauthorized) return unauthorized;

  const { issueId } = await context.params;
  if (!ISSUE_ID.test(issueId)) return bad("Invalid issueId");

  const room = getIssueRoomName(issueId);
  try {
    const result = await withCollabDoc(room, (doc) => {
      const state = readIssue(doc);
      if (!state.exists) return "missing" as const;
      if (state.deleted) return "deleted" as const;
      doc.getMap("meta").set("deleted", true);
      return "deleted" as const;
    });

    if (result === "missing") return bad("Issue not found", 404);

    // Stopping here would leave a soft-deleted issue in the index forever,
    // so a failed index sync is reported instead of being swallowed.
    await withCollabDoc(INDEX_ROOM, (doc) => deleteIssueFromIndex(doc, issueId));
    return NextResponse.json({ ok: true, issueId });
  } catch (error) {
    console.error("delete issue failed", error);
    return bad("Could not reach the collaboration server", 502);
  }
}
