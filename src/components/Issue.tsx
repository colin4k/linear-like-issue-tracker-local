"use client";

import Link from "next/link";
import { useEffect, useMemo } from "react";
import { Presence } from "@/components/Presence";
import { Comments } from "@/components/Comments";
import { Editor } from "@/components/Editor";
import { IssueProperties } from "@/components/IssueProperties";
import { IssueLabels } from "@/components/IssueLabels";
import { IssueActions } from "@/components/IssueActions";
import { IssueLinks } from "@/components/IssueLinks";
import { Attachments } from "@/components/Attachments";
import { Status } from "@/components/Status";
import { useCollab, useRevision } from "@/collab/room";
import { readIssue } from "@/collab/issue";

export function Issue({ issueId }: { issueId: string }) {
  const { doc, provider, synced, error } = useCollab();
  const revision = useRevision(doc);
  const state = useMemo(() => readIssue(doc), [doc, revision]);

  // Keep the shared index (issue list) in step with edits made in this room.
  const summaryKey = [
    state.title,
    state.progress,
    state.priority,
    state.assignedTo,
    state.labels.join(","),
    state.attachments.length,
    state.comments.length,
    state.comments[state.comments.length - 1]?.body ?? "",
  ].join("|");

  useEffect(() => {
    if (!synced || !state.exists) return;

    const timer = setTimeout(() => {
      void fetch("/api/issues/summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ issueId }),
      }).catch(() => undefined);
    }, 900);

    return () => clearTimeout(timer);
  }, [issueId, synced, state.exists, summaryKey]);

  if (error) {
    return (
      <div className="max-w-[840px] mx-auto pt-20 px-12">
        <h1 className="text-2xl font-bold my-6">Cannot connect</h1>
        <p className="text-sm text-neutral-600">
          The collaboration server rejected the connection: {error}
        </p>
      </div>
    );
  }

  if (!provider) {
    return (
      <div className="h-full flex flex-col">
        <header className="flex justify-between border-b h-10 px-4 items-center">
          <Status />
        </header>
        <div className="p-12 text-sm text-neutral-500">Loading issue…</div>
      </div>
    );
  }

  if (synced && !state.exists) {
    return (
      <div className="max-w-[840px] mx-auto pt-20 px-12">
        <h1 className="text-2xl font-bold my-6">Issue not found</h1>
        <div className="text-sm">
          This issue has been deleted. Go back to the{" "}
          <Link className="font-bold underline" href="/">
            issue list
          </Link>
          .
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col">
      <header className="flex justify-between border-b h-10 px-4 items-center">
        <Status />
        <Presence />
      </header>
      <div className="flex-grow relative">
        <div className="absolute inset-0 flex flex-row">
          <div className="flex-grow h-full overflow-y-scroll">
            <div className="max-w-[840px] mx-auto py-6 relative">
              <div className="px-12">
                <Editor />
                <div className="my-6">
                  <Attachments issueId={issueId} />
                </div>
                <div className="my-6">
                  <IssueLinks />
                </div>
                <div className="border-t my-6" />
                <Comments />
              </div>
            </div>
          </div>
          <div className="border-l flex-grow-0 flex-shrink-0 w-[200px] lg:w-[260px] px-4 flex flex-col gap-4">
            <div>
              <div className="text-xs font-medium text-neutral-600 mb-2 flex h-10 items-center justify-between gap-1">
                <span>Properties</span>
              </div>
              <IssueProperties />
            </div>

            <div>
              <div className="text-xs font-medium text-neutral-600 mb-0 flex h-10 items-center justify-between gap-1">
                <span>Labels</span>
              </div>
              <IssueLabels />
            </div>

            <div>
              <div className="text-xs font-medium text-neutral-600 mb-0 h-10 flex items-center">
                Actions
              </div>
              <IssueActions issueId={issueId} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
