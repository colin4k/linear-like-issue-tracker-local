"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import classNames from "classnames";
import { useCollab, useRevision } from "@/collab/room";
import { readSummaries } from "@/collab/issues";
import { getIdentity } from "@/collab/identity";
import type { IssueSummary, UserInfo } from "@/collab/types";
import { CheckCheckIcon } from "@/icons/CheckCheckIcon";
import { RubbishIcon } from "@/icons/RubbishIcon";

/**
 * Inbox replacement for Liveblocks notifications: the shared index keeps the
 * latest comment per issue, so any issue whose last comment was written by
 * somebody else counts as an unread notification. Read state is local.
 */
const SEEN_KEY = "llt:inbox:seen";

type SeenMap = Record<string, number>;

function loadSeen(): SeenMap {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(window.localStorage.getItem(SEEN_KEY) ?? "{}") as SeenMap;
  } catch {
    return {};
  }
}

function saveSeen(map: SeenMap) {
  try {
    window.localStorage.setItem(SEEN_KEY, JSON.stringify(map));
  } catch {
    // storage may be unavailable (private mode); notifications just stay unread
  }
}

function relativeTime(at: number) {
  const diff = Date.now() - at;
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(at).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

export function Inbox() {
  const { doc, synced, error, retry } = useCollab();
  const revision = useRevision(doc);
  const [me, setMe] = useState<UserInfo | null>(null);
  const [seen, setSeen] = useState<SeenMap>({});

  useEffect(() => {
    setMe(getIdentity());
    setSeen(loadSeen());
  }, []);

  const issues = useMemo(() => readSummaries(doc), [doc, revision]);

  // Issues written before the index carried comment fields have no
  // notification yet; one idempotent backfill per page load fixes that.
  useEffect(() => {
    if (!synced) return;
    void fetch("/api/issues/reindex", { method: "POST" }).catch(() => undefined);
  }, [synced]);

  const notifications = useMemo(() => {
    if (!me) return [] as IssueSummary[];

    return issues
      .filter((issue) => typeof issue.lastCommentAt === "number")
      .filter((issue) => issue.lastCommentAuthor !== me.id)
      .sort((a, b) => (b.lastCommentAt ?? 0) - (a.lastCommentAt ?? 0));
  }, [issues, me]);

  const unreadCount = notifications.filter(
    (issue) => (issue.lastCommentAt ?? 0) > (seen[issue.issueId] ?? 0)
  ).length;

  function markSeen(issueId: string) {
    setSeen((prev) => {
      const next = { ...prev, [issueId]: Date.now() };
      saveSeen(next);
      return next;
    });
  }

  function markAllSeen() {
    setSeen((prev) => {
      const next = { ...prev };
      const now = Date.now();
      for (const issue of notifications) next[issue.issueId] = now;
      saveSeen(next);
      return next;
    });
  }

  function clearAll() {
    markAllSeen();
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="flex items-center justify-between px-4 text-sm border-b h-10 sticky top-0 bg-neutral-50 z-10">
        <span className="font-medium">
          Inbox
          {unreadCount > 0 ? (
            <span className="ml-2 text-xs font-medium text-indigo-600">
              {unreadCount} new
            </span>
          ) : null}
        </span>
        <div className="flex items-center gap-3">
          <span className="text-xs text-neutral-500">
            {synced ? (
              `${notifications.length} threads`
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
          <button
            onClick={markAllSeen}
            title="Mark all as read"
            className="p-1 rounded hover:bg-neutral-200"
          >
            <CheckCheckIcon className="w-4 h-4 text-emerald-700" />
          </button>
          <button
            onClick={clearAll}
            title="Clear notifications"
            className="p-1 rounded hover:bg-neutral-200"
          >
            <RubbishIcon className="w-4 h-4 text-red-700" />
          </button>
        </div>
      </div>

      {synced && notifications.length === 0 ? (
        <div className="text-center text-sm font-medium text-neutral-600 p-4 flex justify-center items-center h-40">
          You have no notifications
        </div>
      ) : null}

      {notifications.map((issue) => {
        const unread = (issue.lastCommentAt ?? 0) > (seen[issue.issueId] ?? 0);
        const who = issue.lastCommentAuthorName ?? issue.lastCommentAuthor ?? "";
        const initials = who.slice(0, 2);

        return (
          <Link
            key={issue.issueId}
            href={`/issue/${issue.issueId}`}
            onClick={() => markSeen(issue.issueId)}
            className={classNames(
              "flex items-center gap-2 px-4 py-2.5 border-b transition-colors hover:bg-neutral-100",
              unread && "bg-blue-100/60"
            )}
          >
            <div className="h-8 w-8 shrink-0 rounded-full bg-neutral-300 text-neutral-700 text-xs font-semibold flex items-center justify-center">
              {initials || "?"}
            </div>
            <div className="flex-grow min-w-0">
              <div className="flex items-center justify-between gap-2">
                <div className="font-medium text-neutral-800 truncate">
                  {issue.title || "Untitled issue"}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs text-neutral-400">
                    {issue.lastCommentAt ? relativeTime(issue.lastCommentAt) : ""}
                  </span>
                  {unread ? (
                    <div className="w-2 h-2 bg-indigo-500 rounded-full" />
                  ) : null}
                </div>
              </div>
              <div className="text-xs text-neutral-500 truncate">
                <span className="text-neutral-600">{who}:</span>{" "}
                {issue.lastCommentBody}
              </div>
            </div>
          </Link>
        );
      })}
    </div>
  );
}
