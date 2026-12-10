"use client";

import Link from "next/link";
import { useMemo } from "react";
import { LABELS, PRIORITY_STATES } from "@/config";
import type { IssueSummary as Summary } from "@/collab/types";
import { useCollab, useRevision } from "@/collab/room";
import { readSummaries } from "@/collab/issues";
import { DashIcon } from "@/icons/DashIcon";
import { ProgressInReviewIcon } from "@/icons/ProgressInReviewIcon";
import { ProgressInProgressIcon } from "@/icons/ProgressInProgressIcon";
import { ProgressTodoIcon } from "@/icons/ProgressTodoIcon";
import { ProgressDoneIcon } from "@/icons/ProgressDoneIcon";

export function IssuesList() {
  const { doc, synced } = useCollab();
  const revision = useRevision(doc);

  const issues = useMemo(() => readSummaries(doc), [doc, revision]);

  const inReview = issues.filter((issue) => issue.progress === "review");
  const inProgress = issues.filter((issue) => issue.progress === "progress");
  const todo = issues.filter((issue) => issue.progress === "todo");
  const none = issues.filter((issue) => issue.progress === "none");
  const done = issues.filter((issue) => issue.progress === "done");

  return (
    <div className="h-full overflow-y-auto">
      <div className="flex items-center justify-between px-4 text-sm border-b h-10 sticky top-0 bg-neutral-50 z-10">
        <span className="font-medium">Issues</span>
        <span className="text-xs text-neutral-500">
          {synced ? `${issues.length} total` : "Connecting…"}
        </span>
      </div>

      {issues.length === 0 && synced ? (
        <div className="px-4 py-10 text-sm text-neutral-500">
          No issues yet. Create one with the + button.
        </div>
      ) : null}

      <Group title="In Review" icon={<ProgressInReviewIcon className="w-4 h-4 text-emerald-500" />} issues={inReview} />
      <Group title="In Progress" icon={<ProgressInProgressIcon className="w-4 h-4 text-yellow-500" />} issues={inProgress} />
      <Group title="Todo" icon={<ProgressTodoIcon className="w-4 h-4 text-neutral-500" />} issues={todo} />
      <Group title="None" icon={<DashIcon className="w-4 h-4 text-neutral-500" />} issues={none} />
      <Group title="Done" icon={<ProgressDoneIcon className="w-4 h-4 text-indigo-500" />} issues={done} />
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
