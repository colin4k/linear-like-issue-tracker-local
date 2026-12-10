import { NextRequest, NextResponse } from "next/server";
import { withCollabDoc } from "@/lib/server/collab";
import { readIssue } from "@/collab/issue";
import {
  deleteIssueFromIndex,
  getIssueRoomName,
  updateSummary,
} from "@/collab/issues";

/**
 * Copies an issue's summary fields into the shared index room. Clients call
 * this after they edit an issue so the list stays in sync. Keeping the mirror
 * here (instead of a server hook) means it behaves the same in dev and prod.
 */
export async function POST(request: NextRequest) {
  let issueId = "";

  try {
    const body = await request.json();
    issueId = String(body?.issueId ?? "");
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!/^[A-Za-z0-9_-]{1,64}$/.test(issueId)) {
    return NextResponse.json({ error: "Invalid issueId" }, { status: 400 });
  }

  try {
    const state = await withCollabDoc(getIssueRoomName(issueId), (doc) =>
      readIssue(doc)
    );

    await withCollabDoc("index", (doc) => {
      if (!state.exists || state.deleted) {
        deleteIssueFromIndex(doc, issueId);
        return;
      }

      updateSummary(doc, issueId, {
        title: state.title,
        progress: state.progress,
        priority: state.priority,
        assignedTo: state.assignedTo,
        labels: state.labels,
        attachmentCount: state.attachments.length,
      });
    });
  } catch (error) {
    console.error("Failed to sync issue summary", error);
    return NextResponse.json(
      { error: "Could not reach the collaboration server" },
      { status: 502 }
    );
  }

  return NextResponse.json({ ok: true });
}
