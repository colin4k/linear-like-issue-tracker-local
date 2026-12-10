import { NextRequest, NextResponse } from "next/server";
import { nanoid } from "nanoid";
import { withCollabDoc } from "@/lib/server/collab";
import {
  deleteIssueFromIndex,
  ensureIssueEntry,
  getIssueRoomName,
} from "@/collab/issues";
import { initIssueDoc } from "@/collab/issue";


export async function POST(request: NextRequest) {
  let authorId = "";

  try {
    const body = await request.json();
    authorId = String(body?.authorId ?? "");
  } catch {
    // no body is fine
  }

  const issueId = nanoid(10).toLowerCase().replace(/[^a-z0-9]/g, "");

  try {
    await withCollabDoc(getIssueRoomName(issueId), (doc) => {
      initIssueDoc(doc, { title: "Untitled issue" });
    });

    await withCollabDoc("index", (doc) => {
      ensureIssueEntry(doc, issueId);
    });
  } catch (error) {
    console.error("Failed to create issue", error);
    return NextResponse.json(
      { error: "Could not reach the collaboration server" },
      { status: 502 }
    );
  }

  return NextResponse.json({ issueId });
}

export async function DELETE(request: NextRequest) {
  const issueId = request.nextUrl.searchParams.get("issueId") ?? "";

  if (!/^[A-Za-z0-9_-]{1,64}$/.test(issueId)) {
    return NextResponse.json({ error: "Invalid issueId" }, { status: 400 });
  }

  try {
    await withCollabDoc(getIssueRoomName(issueId), (doc) => {
      doc.getMap<unknown>("meta").set("deleted", true);
    });

    await withCollabDoc("index", (doc) => {
      deleteIssueFromIndex(doc, issueId);
    });
  } catch (error) {
    console.error("Failed to delete issue", error);
    return NextResponse.json(
      { error: "Could not reach the collaboration server" },
      { status: 502 }
    );
  }

  return NextResponse.json({ ok: true });
}
