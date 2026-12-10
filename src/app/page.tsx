"use client";

import { AppShell } from "@/components/AppShell";
import { IssuesList } from "@/components/IssuesList";
import { CollabRoom } from "@/collab/room";
import { INDEX_ROOM } from "@/collab/issues";

export default function PageIssue() {
  return (
    <AppShell>
      <CollabRoom name={INDEX_ROOM}>
        <IssuesList />
      </CollabRoom>
    </AppShell>
  );
}
