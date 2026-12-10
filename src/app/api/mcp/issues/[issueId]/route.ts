import { NextRequest, NextResponse } from "next/server";
import { ISSUE_PROGRESS_IDS } from "@/config";
import { withCollabDoc } from "@/lib/server/collab";
import { assertMcpToken } from "@/lib/server/mcp-auth";
import { readDescriptionText, writeDescriptionText } from "@/lib/server/description";
import { syncIssueSummary } from "@/lib/server/summary-sync";
import { getIssueRoomName } from "@/collab/issues";
import { readIssue, setProperty, setTitle } from "@/collab/issue";
import type { IssueLabelId, IssuePriorityId, IssueProgressId } from "@/config";

export const runtime = "nodejs";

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

  try {
    const updated = await withCollabDoc(getIssueRoomName(issueId), (doc) => {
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
      if (body.links !== undefined) {
        const links = doc.getArray<string>("links");
        doc.transact(() => {
          links.delete(0, links.length);
          const unique = Array.from(new Set(body.links!.map((l) => l.trim()).filter(Boolean)));
          if (unique.length) links.insert(0, unique);
        });
      }

      return readIssue(doc);
    });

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
