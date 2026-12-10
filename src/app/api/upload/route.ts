import { NextRequest, NextResponse } from "next/server";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { nanoid } from "nanoid";


export const UPLOAD_ROOT =
  process.env.UPLOAD_DIR || path.join(process.cwd(), "data", "uploads");

const MAX_SIZE = 25 * 1024 * 1024; // 25 MB

const ALLOWED = new Map<string, string>([
  [".md", "text/markdown"],
  [".markdown", "text/markdown"],
  [".txt", "text/plain"],
  [".pdf", "application/pdf"],
  [".doc", "application/msword"],
  [
    ".docx",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ],
  [".xls", "application/vnd.ms-excel"],
  [
    ".xlsx",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ],
  [".png", "image/png"],
  [".jpg", "image/jpeg"],
  [".jpeg", "image/jpeg"],
  [".webp", "image/webp"],
  [".gif", "image/gif"],
  [".svg", "image/svg+xml"],
  [".csv", "text/csv"],
  [".json", "application/json"],
]);

const ISSUE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

export async function POST(request: NextRequest) {
  const form = await request.formData();
  const issueId = String(form.get("issueId") ?? "").trim();
  const file = form.get("file");

  if (!ISSUE_ID_RE.test(issueId)) {
    return NextResponse.json({ error: "Invalid issueId" }, { status: 400 });
  }

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Missing file" }, { status: 400 });
  }

  if (file.size === 0) {
    return NextResponse.json({ error: "Empty file" }, { status: 400 });
  }

  if (file.size > MAX_SIZE) {
    return NextResponse.json(
      { error: `File is larger than ${MAX_SIZE / 1024 / 1024} MB` },
      { status: 413 }
    );
  }

  const originalName = path.basename(file.name || "file");
  const ext = path.extname(originalName).toLowerCase();
  const mime = ALLOWED.get(ext);

  if (!mime) {
    return NextResponse.json(
      {
        error: `Unsupported file type: ${ext || "(none)"}`,
        allowed: Array.from(ALLOWED.keys()),
      },
      { status: 415 }
    );
  }

  const id = nanoid(12);
  const storedName = `${id}${ext}`;
  const dir = path.join(UPLOAD_ROOT, issueId);

  await mkdir(dir, { recursive: true });
  const bytes = new Uint8Array(await file.arrayBuffer());
  await writeFile(path.join(dir, storedName), bytes);

  return NextResponse.json({
    attachment: {
      id,
      name: originalName,
      size: file.size,
      mime,
      url: `/api/files/${issueId}/${storedName}`,
      uploadedAt: Date.now(),
      uploadedBy: String(form.get("uploadedBy") ?? ""),
    },
  });
}
