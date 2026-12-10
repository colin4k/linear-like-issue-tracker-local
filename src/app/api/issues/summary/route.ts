import { NextRequest, NextResponse } from "next/server";
import { syncIssueSummary } from "@/lib/server/summary-sync";

/**
 * Copies an issue's summary fields into the shared index room. Clients call
 * this after they edit an issue so the list and inbox stay in sync. Keeping
 * the mirror here (instead of a server hook) means it behaves the same in dev
 * and prod.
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
    await syncIssueSummary(issueId);
  } catch (error) {
    console.error("Failed to sync issue summary", error);
    return NextResponse.json(
      { error: "Could not reach the collaboration server" },
      { status: 502 }
    );
  }

  return NextResponse.json({ ok: true });
}
