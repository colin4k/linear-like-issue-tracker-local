"use client";

import { useMemo } from "react";
import { LABELS } from "@/config";
import { Select } from "@/components/Select";
import { PlusIcon } from "@/icons/PlusIcon";
import { useCollab, useRevision } from "@/collab/room";
import { readIssue, toggleLabel } from "@/collab/issue";

export function IssueLabels() {
  const { doc } = useCollab();
  const revision = useRevision(doc);
  const state = useMemo(() => readIssue(doc), [doc, revision]);

  const labelItems = LABELS.map((label) => ({
    ...label,
    disabled: state.labels.includes(label.id),
  }));

  return (
    <div className="text-sm flex gap-1.5 justify-start items-start font-medium max-w-full flex-wrap">
      {LABELS.filter((label) => state.labels.includes(label.id)).map(
        ({ id, text }) => (
          <div
            key={id}
            className="text-sm font-medium rounded-full px-2 py-0.5 border shadow-xs flex items-center gap-1.5 select-none text-neutral-700"
          >
            <div className="bg-neutral-400/60 rounded-full w-2 h-2" />
            {text}
            <button
              className="text-base leading-none pb-0.5 text-neutral-400"
              onClick={() => doc && toggleLabel(doc, id)}
            >
              ×
            </button>
          </div>
        )
      )}
      <div className="overflow-hidden bg-transparent rounded-full transition-colors h-[26px]">
        <Select
          id="add-label"
          value={"add"}
          items={[
            {
              id: "add",
              jsx: <PlusIcon className="w-4 h-4 -mt-0.5" />,
            },
            ...labelItems,
          ]}
          adjustFirstItem="hide"
          onValueChange={(value) => {
            if (doc && value !== "add") toggleLabel(doc, value as never);
          }}
        />
      </div>
    </div>
  );
}
