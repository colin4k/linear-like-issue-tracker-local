"use client";

import { AppShell } from "@/components/AppShell";
import { Inbox } from "@/components/Inbox";
import { CollabRoom } from "@/collab/room";
import { INDEX_ROOM } from "@/collab/issues";

export default function InboxPage() {
  return (
    <AppShell>
      <CollabRoom name={INDEX_ROOM}>
        <Inbox />
      </CollabRoom>
    </AppShell>
  );
}
