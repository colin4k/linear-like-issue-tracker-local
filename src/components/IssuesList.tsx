"use client";

import Link from "next/link";
import { useMemo } from "react";
import { LABELS, PRIORITY_STATES, PROGRESS_STATES } from "@/config";
import type { IssueSummary as Summary } from "@/collab/types";
import { useCollab, useRevision } from "@/collab/room";
import { readSummaries } from "@/collab/issues";

export function IssuesList() {
  const { doc, synced, error, retry } = useCollab();
  const revision = useRevision(doc);

  const issues = useMemo(() => readSummaries(doc), [doc, revision]);

  const groups = PROGRESS_STATES.map((state) => ({
    state,
    items: issues.filter((issue) => issue.progress === state.id),
  }));

  return (
    <div className="h-full overflow-y-auto">
      <div className="flex items-center justify-between px-4 text-sm border-b h-10 sticky top-0 bg-neutral-50 z-10">
        <span className="font-medium">Issues</span>
        <span className="text-xs text-neutral-500">
          {synced ? (
            `${issues.length} total`
          ) : error ? (
            <button
              type="button"
              onClick={retry}
              className="underline decoration-dotted text-red-600"
              title={error}
            >
              Connection failed · Retry
            </button>
          ) : (
            "Connecting…"
          )}
        </span>
      </div>

      {issues.length === 0 && synced ? (
        <div className="px-4 py-10 text-sm text-neutral-500">
          No issues yet. Create one with the + button.
        </div>
      ) : null}

      {groups.map(({ state, items }) => (
        <Group key={state.id} title={state.text} icon={state.icon} issues={items} />
      ))}
    </div>
  );
}

function Group({
  title,
  icon,
  issues,
}: {
  title: string;
  icon: React.ReactNode;
  issues: Summary[];
}) {
  if (issues.length === 0) return null;

  return (
    <>
      <div className="flex items-center gap-2 bg-neutral-200/60 px-4 py-1.5 text-sm font-medium text-neutral-800 w-full">
        {icon}
        {title}
        <span className="text-xs text-neutral-500">{issues.length}</span>
      </div>
      {issues.map((issue) => (
        <Row key={issue.issueId} issue={issue} />
      ))}
    </>
  );
}

function Row({ issue }: { issue: Summary }) {
  const date = new Date(issue.createdAt).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });

  return (
    <Link
      href={`/issue/${issue.issueId}`}
      className="flex h-10 items-center justify-between px-4 text-sm transition-colors hover:bg-neutral-100 border-b"
    >
      <div className="flex gap-2 items-center min-w-0">
        <div className="w-5 shrink-0">
          {PRIORITY_STATES.find((p) => p.id === issue.priority)?.icon}
        </div>
        <div className="font-medium truncate">{issue.title || "Untitled issue"}</div>
        {issue.attachmentCount > 0 ? (
          <span className="text-xs text-neutral-500 shrink-0" title="Attachments">
            📎 {issue.attachmentCount}
          </span>
        ) : null}
      </div>
      <div className="flex gap-3 items-center shrink-0">
        <div className="flex gap-2 items-center">
          {LABELS.filter((label) => issue.labels.includes(label.id)).map(
            ({ id, text }) => (
              <div
                key={id}
                className="text-sm rounded-full px-2 py-0.5 border shadow-xs flex items-center gap-1.5 select-none text-neutral-700"
              >
                <div className="bg-neutral-400/60 rounded-full w-2 h-2" />
                {text}
              </div>
            )
          )}
        </div>
        <div className="flex-none w-12 text-right text-xs">{date}</div>
      </div>
    </Link>
  );
}
