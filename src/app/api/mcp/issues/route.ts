import { NextRequest, NextResponse } from "next/server";
import { nanoid } from "nanoid";
import { ISSUE_PROGRESS_IDS } from "@/config";
import { withCollabDoc } from "@/lib/server/collab";
import { assertMcpToken } from "@/lib/server/mcp-auth";
import { writeDescriptionText } from "@/lib/server/description";
import { syncIssueSummary } from "@/lib/server/summary-sync";
import { MAX_DESCRIPTION, MAX_TITLE, sanitizeLinks } from "@/lib/server/validate";
import {
  ensureIssueEntry,
  getIssueRoomName,
  readSummaries,
} from "@/collab/issues";
import { initIssueDoc } from "@/collab/issue";
import type { IssueLabelId, IssuePriorityId, IssueProgressId } from "@/config";

const PROGRESS = new Set<string>(ISSUE_PROGRESS_IDS);
const PRIORITY = new Set(["none", "urgent", "high", "medium", "low"]);
const LABELS = new Set(["feature", "bug", "engineering", "design", "product"]);

type CreateBody = {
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

export async function GET(request: NextRequest) {
  const denied = assertMcpToken(request);
  if (denied) return denied;

  const params = request.nextUrl.searchParams;
  const progress = params.get("progress") ?? "";
  const priority = params.get("priority") ?? "";
  const assignedTo = params.get("assignedTo") ?? "";
  const label = params.get("label") ?? "";
  const search = (params.get("search") ?? "").trim().toLowerCase();
  const limit = Math.min(Number(params.get("limit") ?? 50) || 50, 200);

  if (progress && !PROGRESS.has(progress)) {
    return bad(`Unknown progress "${progress}"`);
  }

  try {
    const summaries = await withCollabDoc("index", (doc) => readSummaries(doc));

    const issues = summaries
      .filter((issue) => !progress || issue.progress === progress)
      .filter((issue) => !priority || issue.priority === priority)
      .filter((issue) => !assignedTo || issue.assignedTo === assignedTo)
      .filter((issue) => !label || issue.labels.includes(label as never))
      .filter((issue) => !search || issue.title.toLowerCase().includes(search))
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, limit)
      .map((issue) => ({
        issueId: issue.issueId,
        title: issue.title,
        progress: issue.progress,
        priority: issue.priority,
        assignedTo: issue.assignedTo,
        labels: issue.labels,
        commentsCount: issue.commentsCount,
        createdAt: issue.createdAt,
        updatedAt: issue.updatedAt,
        url: `/issue/${issue.issueId}`,
      }));

    return NextResponse.json({ issues });
  } catch (error) {
    console.error("MCP list issues failed", error);
    return NextResponse.json(
      { error: "Could not reach the collaboration server" },
      { status: 502 }
    );
  }
}

export async function POST(request: NextRequest) {
  const denied = assertMcpToken(request);
  if (denied) return denied;

  let body: CreateBody;
  try {
    body = (await request.json()) as CreateBody;
  } catch {
    return bad("Invalid JSON body");
  }

  const title = String(body.title ?? "").trim();
  if (!title) return bad("title is required");
  if (title.length > MAX_TITLE) return bad(`title is longer than ${MAX_TITLE} characters`);
  if (body.description !== undefined) {
    if (typeof body.description !== "string") return bad("description must be a string");
    if (body.description.length > MAX_DESCRIPTION) {
      return bad(`description is longer than ${MAX_DESCRIPTION} characters; attach long content instead`);
    }
  }

  if (body.links === null) {
    return bad("links must be an array of absolute http(s) URLs");
  }
  const links = sanitizeLinks(body.links);
  if (links === null) return bad("links must be absolute http(s) URLs");

  const progress = String(body.progress ?? "none");
  const priority = String(body.priority ?? "none");
  const assignedTo = String(body.assignedTo ?? "none");

  if (!PROGRESS.has(progress)) return bad(`Unknown progress "${progress}"`);
  if (!PRIORITY.has(priority)) return bad(`Unknown priority "${priority}"`);
  for (const label of body.labels ?? []) {
    if (!LABELS.has(label)) return bad(`Unknown label "${label}"`);
  }

  const issueId = nanoid(10).toLowerCase().replace(/[^a-z0-9]/g, "");
  const room = getIssueRoomName(issueId);

  try {
    await withCollabDoc(room, (doc) => {
      initIssueDoc(doc, {
        title,
        progress: progress as IssueProgressId,
        priority: priority as IssuePriorityId,
        assignedTo,
        labels: (body.labels ?? []) as IssueLabelId[],
      });

      if (body.description !== undefined) {
        writeDescriptionText(doc, body.description);
      }

      if (links.length) {
        const linksArray = doc.getArray<string>("links");
        doc.transact(() => linksArray.insert(0, links));
      }
    });

    await withCollabDoc("index", (doc) => {
      ensureIssueEntry(doc, issueId);
    });

    try {
      await syncIssueSummary(issueId);
    } catch (syncError) {
      console.error("MCP create issue: summary sync failed", syncError);
    }

    return NextResponse.json({
      issueId,
      title,
      progress,
      priority,
      assignedTo,
      labels: body.labels ?? [],
      url: `/issue/${issueId}`,
    });
  } catch (error) {
    console.error("MCP create issue failed", error);
    return NextResponse.json(
      { error: "Could not reach the collaboration server" },
      { status: 502 }
    );
  }
}
