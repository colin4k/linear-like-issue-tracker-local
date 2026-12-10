"use client";

import { useMemo } from "react";
import { PRIORITY_STATES, PROGRESS_STATES } from "@/config";
import { Select } from "@/components/Select";
import { useCollab, useRevision } from "@/collab/room";
import { readIssue, setProperty } from "@/collab/issue";
import { getIdentity } from "@/collab/identity";
import type { UserInfo } from "@/collab/types";

export function IssueProperties() {
  const { doc } = useCollab();
  const revision = useRevision(doc);
  const state = useMemo(() => readIssue(doc), [doc, revision]);
  const identity = useMemo(() => getIdentity(), []);

  const assigneeItems = useMemo(
    () => [
      { id: "none", jsx: <div className="text-neutral-600">Not assigned</div> },
      { id: identity.id, jsx: <AvatarAndName user={identity} /> },
    ],
    [identity]
  );

  return (
    <div className="text-sm flex flex-col gap-3 justify-start items-start font-medium">
      <Select
        id="progress"
        value={state.progress}
        items={PROGRESS_STATES as never}
        adjustFirstItem="split"
        onValueChange={(value) => doc && setProperty(doc, "progress", value)}
      />

      <Select
        id="priority"
        value={state.priority}
        items={PRIORITY_STATES as never}
        adjustFirstItem="split"
        onValueChange={(value) => doc && setProperty(doc, "priority", value)}
      />

      <Select
        id="assignedTo"
        value={state.assignedTo}
        items={assigneeItems}
        adjustFirstItem="split"
        onValueChange={(value) => doc && setProperty(doc, "assignedTo", value)}
      />
    </div>
  );
}

function AvatarAndName({ user }: { user: UserInfo }) {
  return (
    <div className="flex items-center gap-2">
      <div className="block w-4 h-4 rounded-full overflow-hidden">
        <img src={user.avatar} alt={user.name} />
      </div>
      {user.name}
    </div>
  );
}
