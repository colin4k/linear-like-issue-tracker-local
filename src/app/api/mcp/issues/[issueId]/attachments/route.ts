import { NextRequest, NextResponse } from "next/server";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { nanoid } from "nanoid";
import { withCollabDoc } from "@/lib/server/collab";
import { assertMcpToken } from "@/lib/server/mcp-auth";
import { syncIssueSummary } from "@/lib/server/summary-sync";
import { getIssueRoomName } from "@/collab/issues";
import { addAttachment, readIssue } from "@/collab/issue";
import type { Attachment } from "@/collab/types";

const ISSUE_ID = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_CONTENT = 2 * 1024 * 1024; // 2 MB of UTF-8 text
const ALLOWED = new Map<string, string>([
  [".md", "text/markdown"],
  [".markdown", "text/markdown"],
  [".txt", "text/plain"],
  [".json", "application/json"],
  [".csv", "text/csv"],
]);

const UPLOAD_ROOT =
  process.env.UPLOAD_DIR || path.join(process.cwd(), "data", "uploads");

type AttachmentBody = {
  name?: string;
  content?: string;
  uploadedBy?: string;
};

function bad(error: string, status = 400) {
  return NextResponse.json({ error }, { status });
}

/**
 * Attaches a text file (typically a long Markdown body) to an issue. The
 * file is stored under the same upload root as the browser uploader so the
 * existing /api/files route can serve it. Text only: this endpoint exists so
 * agents can move >1000 character issue bodies out of the description and
 * into a downloadable document.
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ issueId: string }> }
) {
  const unauthorized = assertMcpToken(request);
  if (unauthorized) return unauthorized;

  const { issueId } = await context.params;
  if (!ISSUE_ID.test(issueId)) return bad("Invalid issueId");

  let body: AttachmentBody;
  try {
    body = (await request.json()) as AttachmentBody;
  } catch {
    return bad("Invalid JSON body");
  }

  const name = path.basename(String(body.name ?? "").trim());
  const content = typeof body.content === "string" ? body.content : "";
  if (!name) return bad("name is required");
  if (!content) return bad("content is required");
  if (Buffer.byteLength(content, "utf8") > MAX_CONTENT) {
    return bad("content is larger than 2 MB", 413);
  }

  const ext = path.extname(name).toLowerCase();
  const mime = ALLOWED.get(ext) ?? "text/markdown";
  if (!ALLOWED.has(ext)) {
    return bad(`Unsupported file type: ${ext || "(none)"}`, 415);
  }

  const id = nanoid(12);
  const storedName = `${id}${ext}`;
  const dir = path.join(UPLOAD_ROOT, issueId);
  const filePath = path.join(dir, storedName);

  await mkdir(dir, { recursive: true });
  await writeFile(filePath, content, "utf8");

  const attachment: Attachment = {
    id,
    name,
    size: Buffer.byteLength(content, "utf8"),
    mime,
    url: `/api/files/${issueId}/${storedName}`,
    uploadedAt: Date.now(),
    uploadedBy: String(body.uploadedBy ?? "__AI_AGENT"),
  };

  const created = await withCollabDoc(getIssueRoomName(issueId), (doc) => {
    const state = readIssue(doc);
    if (!state.exists || state.deleted) return false;
    addAttachment(doc, attachment);
    return true;
  });

  if (!created) {
    await unlink(filePath).catch(() => {});
    return bad("Issue not found", 404);
  }

  await syncIssueSummary(issueId);

  return NextResponse.json({ attachment, url: attachment.url }, { status: 201 });
}
