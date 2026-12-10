import { NextRequest, NextResponse } from "next/server";
import { nanoid } from "nanoid";
import { withCollabDoc } from "@/lib/server/collab";
import { assertMcpToken } from "@/lib/server/mcp-auth";
import { syncIssueSummary } from "@/lib/server/summary-sync";
import { MAX_COMMENT } from "@/lib/server/validate";
import { getIssueRoomName } from "@/collab/issues";
import { addComment, readIssue } from "@/collab/issue";
import type { CommentItem } from "@/collab/types";

const ISSUE_ID = /^[A-Za-z0-9_-]{1,64}$/;

type CommentBody = {
  body?: string;
  authorId?: string;
  authorName?: string;
  parentId?: string;
};

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ issueId: string }> }
) {
  const denied = assertMcpToken(request);
  if (denied) return denied;

  const { issueId } = await context.params;
  if (!ISSUE_ID.test(issueId)) {
    return NextResponse.json({ error: "Invalid issueId" }, { status: 400 });
  }

  try {
    const comments = await withCollabDoc(getIssueRoomName(issueId), (doc) =>
      readIssue(doc).comments.slice().sort((a, b) => a.createdAt - b.createdAt)
    );

    return NextResponse.json({ comments });
  } catch (error) {
    console.error("MCP list comments failed", error);
    return NextResponse.json(
      { error: "Could not reach the collaboration server" },
      { status: 502 }
    );
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ issueId: string }> }
) {
  const denied = assertMcpToken(request);
  if (denied) return denied;

  const { issueId } = await context.params;
  if (!ISSUE_ID.test(issueId)) {
    return NextResponse.json({ error: "Invalid issueId" }, { status: 400 });
  }

  // Fast-fail only: a chunked request without Content-Length bypasses this.
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > MAX_COMMENT * 6 + 1024) {
    return NextResponse.json({ error: "Request body is too large" }, { status: 413 });
  }

  let data: CommentBody;
  try {
    data = (await request.json()) as CommentBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const body = String(data.body ?? "").trim();
  if (!body) {
    return NextResponse.json({ error: "body is required" }, { status: 400 });
  }
  if (body.length > MAX_COMMENT) {
    return NextResponse.json(
      { error: `body is longer than ${MAX_COMMENT} characters; attach long content instead` },
      { status: 400 }
    );
  }

  const comment: CommentItem = {
    id: nanoid(10).toLowerCase().replace(/[^a-z0-9]/g, ""),
    authorId: String(data.authorId ?? "__AI_AGENT"),
    authorName: data.authorName,
    body,
    createdAt: Date.now(),
    parentId: data.parentId || undefined,
  };

  try {
    const created = await withCollabDoc(getIssueRoomName(issueId), (doc) => {
      const state = readIssue(doc);
      if (!state.exists || state.deleted) return null;
      addComment(doc, comment);
      return comment;
    });

    if (!created) {
      return NextResponse.json({ error: "Issue not found" }, { status: 404 });
    }

    try {
      await syncIssueSummary(issueId);
    } catch (syncError) {
      console.error("MCP add comment: summary sync failed", syncError);
    }

    return NextResponse.json({ comment: created });
  } catch (error) {
    console.error("MCP add comment failed", error);
    return NextResponse.json(
      { error: "Could not reach the collaboration server" },
      { status: 502 }
    );
  }
}
