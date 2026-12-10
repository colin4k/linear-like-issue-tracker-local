import { NextRequest, NextResponse } from "next/server";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { UPLOAD_ROOT } from "@/app/api/upload/route";


const ISSUE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const FILE_NAME_RE = /^[A-Za-z0-9_-]{1,64}\.[A-Za-z0-9]{1,10}$/;

const MIME: Record<string, string> = {
  ".md": "text/markdown; charset=utf-8",
  ".markdown": "text/markdown; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".json": "application/json",
  ".pdf": "application/pdf",
  ".doc": "application/msword",
  ".docx":
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xls": "application/vnd.ms-excel",
  ".xlsx":
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
};

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  const { path: segments } = await params;

  if (segments.length !== 2) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const [issueId, fileName] = segments;

  if (!ISSUE_ID_RE.test(issueId) || !FILE_NAME_RE.test(fileName)) {
    return NextResponse.json({ error: "Invalid path" }, { status: 400 });
  }

  const root = path.resolve(UPLOAD_ROOT);
  const filePath = path.resolve(root, issueId, fileName);

  if (!filePath.startsWith(root + path.sep)) {
    return NextResponse.json({ error: "Invalid path" }, { status: 400 });
  }

  try {
    const info = await stat(filePath);
    if (!info.isFile()) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const bytes = await readFile(filePath);
    const ext = path.extname(fileName).toLowerCase();
    const mime = MIME[ext] ?? "application/octet-stream";

    // Markdown and images render inline; office documents download.
    const inline =
      ext === ".md" ||
      ext === ".markdown" ||
      ext === ".txt" ||
      ext === ".csv" ||
      ext === ".json" ||
      mime.startsWith("image/") ||
      mime === "application/pdf";

    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "Content-Type": mime,
        "Content-Length": String(bytes.byteLength),
        "Content-Disposition": `${
          inline ? "inline" : "attachment"
        }; filename*=UTF-8''${encodeURIComponent(fileName)}`,
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
}
