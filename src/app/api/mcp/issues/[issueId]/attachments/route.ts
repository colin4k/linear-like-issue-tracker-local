import { NextRequest, NextResponse } from "next/server";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { nanoid } from "nanoid";
import { withCollabDoc } from "@/lib/server/collab";
import { assertMcpToken } from "@/lib/server/mcp-auth";
import { syncIssueSummary } from "@/lib/server/summary-sync";
import { UPLOAD_ROOT } from "@/app/api/upload/route";
import { getIssueRoomName } from "@/collab/issues";
import { addAttachment, readIssue } from "@/collab/issue";
import type { Attachment } from "@/collab/types";

const ISSUE_ID = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_CONTENT = 2 * 1024 * 1024; // 2 MB of UTF-8 text
const MAX_NAME = 240;
const MAX_UPLOADER = 64;
const ALLOWED = new Map<string, string>([
  [".md", "text/markdown"],
  [".markdown", "text/markdown"],
  [".txt", "text/plain"],
  [".json", "application/json"],
  [".csv", "text/csv"],
]);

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

  // Reject oversized payloads before parsing them (json() buffers the body).
  const declared = Number(request.headers.get("content-length") ?? "0");
  // Fast-fail screen only (a chunked request without Content-Length bypasses
  // it): JSON escaping can inflate UTF-8 text ~2-3x, and the real 2 MB check
  // runs on the decoded string below.
  if (Number.isFinite(declared) && declared > MAX_CONTENT * 6) {
    return bad("Request body is larger than 12 MB", 413);
  }

  let body: AttachmentBody;
  try {
    body = (await request.json()) as AttachmentBody;
  } catch {
    return bad("Invalid JSON body");
  }

  const rawName = String(body.name ?? "").trim();
  if (!rawName) return bad("name is required");
  if (rawName.length > MAX_NAME) return bad("name is longer than 240 characters");
  const name = path.basename(rawName).replace(/[\u0000-\u001f\u007f]/g, "");
  if (!name) return bad("name is required");

  const content = typeof body.content === "string" ? body.content : "";
  if (!content) return bad("content is required");

  const size = Buffer.byteLength(content, "utf8");
  if (size > MAX_CONTENT) return bad("content is larger than 2 MB", 413);

  const ext = path.extname(name).toLowerCase();
  const mime = ALLOWED.get(ext);
  if (!mime) {
    return bad(`Unsupported file type: ${ext || "(none)"}`, 415);
  }

  const uploadedBy = String(body.uploadedBy ?? "__AI_AGENT").slice(0, MAX_UPLOADER);

  const id = nanoid(12);
  const storedName = `${id}${ext}`;
  const dir = path.join(UPLOAD_ROOT, issueId);
  const filePath = path.join(dir, storedName);

  const attachment: Attachment = {
    id,
    name,
    size,
    mime,
    url: `/api/files/${issueId}/${storedName}`,
    uploadedAt: Date.now(),
    uploadedBy,
  };

  let committed = false;
  try {
    await mkdir(dir, { recursive: true });
    await writeFile(filePath, content, "utf8");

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
    committed = true;

    // The attachment is already in the issue document. A failing index sync
    // must neither delete the file nor fail the request (a retry would insert
    // a second attachment), so log it and still answer 201.
    try {
      await syncIssueSummary(issueId);
    } catch (error) {
      console.error("attachments: index sync failed", error);
    }
    return NextResponse.json({ attachment, url: attachment.url }, { status: 201 });
  } catch (error) {
    if (!committed) await unlink(filePath).catch(() => {});
    console.error("attachments: failed to create attachment", error);
    return bad("Could not store the attachment", 502);
  }
}
