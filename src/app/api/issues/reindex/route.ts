import { NextResponse } from "next/server";
import { syncAllIssueSummaries } from "@/lib/server/summary-sync";

/**
 * Backfills the index from every issue room. Clients call this once when the
 * inbox opens so notifications exist for issues written before the index
 * carried comment fields.
 */
export async function POST() {
  try {
    const count = await syncAllIssueSummaries();
    return NextResponse.json({ ok: true, count });
  } catch (error) {
    console.error("Failed to reindex issues", error);
    return NextResponse.json(
      { error: "Could not reach the collaboration server" },
      { status: 502 }
    );
  }
}
