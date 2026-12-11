"use client";

import { useMemo, useState } from "react";
import { nanoid } from "nanoid";
import { RubbishIcon } from "@/icons/RubbishIcon";
import { SubmitIcon } from "@/icons/SubmitIcon";
import { useCollab, useRevision } from "@/collab/room";
import { addComment, readIssue, removeComment } from "@/collab/issue";
import { getIdentity } from "@/collab/identity";
import type { CommentItem } from "@/collab/types";
import { MarkdownView } from "@/components/MarkdownView";

function relativeTime(timestamp: number) {
  const diff = Date.now() - timestamp;
  const minutes = Math.round(diff / 60000);

  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;

  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;

  return new Date(timestamp).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

export function Comments() {
  const { doc } = useCollab();
  const revision = useRevision(doc);
  const state = useMemo(() => readIssue(doc), [doc, revision]);
  const identity = useMemo(() => getIdentity(), []);
  const [body, setBody] = useState("");

  const comments = state.comments.filter(
    (comment) => !comment.parentId
  );

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = body.trim();
    if (!doc || !trimmed) return;

    addComment(doc, {
      id: nanoid(10),
      authorId: identity.id,
      authorName: identity.name,
      body: trimmed,
      createdAt: Date.now(),
    });

    setBody("");
  }

  return (
    <div>
      <div className="my-6 font-medium">Comments</div>

      <form
        onSubmit={handleSubmit}
        className="border border-neutral-200 has-[:focus]:border-neutral-400 rounded-lg overflow-hidden shadow-sm bg-white"
      >
        <textarea
          value={body}
          onChange={(event) => setBody(event.target.value)}
          placeholder="Write a comment…"
          rows={3}
          className="w-full px-3 py-2 text-sm outline-none resize-y min-h-[64px]"
        />
        <div className="flex justify-end px-2 py-1.5 border-t border-neutral-100">
          <button
            type="submit"
            disabled={!body.trim()}
            className="text-neutral-600 hover:text-neutral-900 disabled:opacity-40 transition-colors px-2 py-1"
            title="Send comment"
          >
            <SubmitIcon className="w-4 h-4" />
          </button>
        </div>
      </form>

      <div className="mt-4 flex flex-col gap-4">
        {comments
          .slice()
          .sort((a, b) => a.createdAt - b.createdAt)
          .map((comment) => (
            <CommentRow
              key={comment.id}
              comment={comment}
              isOwn={comment.authorId === identity.id}
              onRemove={() => doc && removeComment(doc, comment.id)}
            />
          ))}
      </div>
    </div>
  );
}

function CommentRow({
  comment,
  isOwn,
  onRemove,
}: {
  comment: CommentItem;
  isOwn: boolean;
  onRemove: () => void;
}) {
  const initials = (comment.authorName ?? comment.authorId).slice(0, 2);

  return (
    <div className="group flex gap-3">
      <div className="w-7 h-7 shrink-0 rounded-full bg-neutral-200 text-[10px] font-semibold flex items-center justify-center text-neutral-600 uppercase">
        {initials}
      </div>
      <div className="flex-grow min-w-0">
        <div className="flex items-center gap-2 text-xs text-neutral-500">
          <span className="font-semibold text-neutral-700">
            {comment.authorName ?? comment.authorId}
          </span>
          <span>{relativeTime(comment.createdAt)}</span>
          {isOwn ? (
            <button
              onClick={onRemove}
              className="ml-auto text-neutral-400 hover:text-neutral-700 opacity-0 group-hover:opacity-100 transition-opacity"
              title="Delete comment"
            >
              <RubbishIcon className="w-3.5 h-3.5" />
            </button>
          ) : null}
        </div>
        <MarkdownView
          text={comment.body}
          className="text-sm break-words mt-1 text-neutral-800"
        />
      </div>
    </div>
  );
}
