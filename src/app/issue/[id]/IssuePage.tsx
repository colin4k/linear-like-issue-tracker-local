"use client";

import { AppShell } from "@/components/AppShell";
import { Issue } from "@/components/Issue";
import { getIssueRoomName } from "@/collab/issues";
import { CollabRoom } from "@/collab/room";

export function IssuePage({ issueId }: { issueId: string }) {
  return (
    <AppShell>
      <CollabRoom name={getIssueRoomName(issueId)}>
        <Issue issueId={issueId} />
      </CollabRoom>
    </AppShell>
  );
}
