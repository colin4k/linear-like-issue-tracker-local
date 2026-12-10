"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { RubbishIcon } from "@/icons/RubbishIcon";
import { PlusIcon } from "@/icons/PlusIcon";
import { SubmitIcon } from "@/icons/SubmitIcon";
import { DeleteIcon } from "@/icons/DeleteIcon";
import { useCollab, useRevision } from "@/collab/room";
import { addLink, readIssue, removeLink } from "@/collab/issue";

export function IssueLinks() {
  const { doc } = useCollab();
  const revision = useRevision(doc);
  const state = useMemo(() => readIssue(doc), [doc, revision]);
  const [creating, setCreating] = useState(false);
  const [url, setUrl] = useState("");

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!doc || !url.trim()) return;
    addLink(doc, url);
    setCreating(false);
    setUrl("");
  }

  return (
    <div>
      <div className="flex justify-between items-center text-sm font-medium text-neutral-500">
        Links
        <button type="button" onClick={() => setCreating(!creating)}>
          {creating ? (
            <DeleteIcon className="w-4 h-4" />
          ) : (
            <PlusIcon className="w-4 h-4" />
          )}
        </button>
      </div>

      {creating ? (
        <form
          className="flex justify-between items-center border border-neutral-200 has-[:focus]:border-neutral-400 rounded-lg overflow-hidden shadow-sm bg-white my-2"
          onSubmit={handleSubmit}
        >
          <input
            placeholder="https://..."
            className="px-3 py-2 flex-grow rounded-lg outline-0 text-sm"
            type="url"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            autoFocus
          />
          <button className="text-neutral-600 hover:text-neutral-900 transition-colors px-3 py-2">
            <SubmitIcon className="w-4 h-4" />
          </button>
        </form>
      ) : null}

      <div>
        {state.links
          .slice()
          .reverse()
          .map((link) => (
            <LinkRow
              key={link}
              link={link}
              onRemove={() => doc && removeLink(doc, link)}
            />
          ))}
      </div>
    </div>
  );
}

function LinkRow({ link, onRemove }: { link: string; onRemove: () => void }) {
  let hostname = link;

  try {
    hostname = new URL(link).hostname.replace(/^www\./, "");
  } catch {
    // keep raw value
  }

  return (
    <div className="isolate relative h-10 text-sm flex justify-between items-center border border-neutral-200 rounded-lg max-w-full shadow-sm bg-white my-2 w-full overflow-hidden">
      <Link
        href={link}
        target="_blank"
        rel="noopener noreferrer"
        className="inset-0 absolute"
      />
      <div className="flex items-center gap-2 whitespace-nowrap flex-grow-1 flex-shrink-1 truncate px-3 py-2">
        <span className="text-neutral-500 text-xs">↗</span>
        <span className="font-medium truncate">{hostname}</span>
        <span className="truncate text-neutral-500 flex-shrink-[100]">{link}</span>
      </div>
      <button
        onClick={onRemove}
        className="z-10 flex-shrink-0 text-neutral-400 hover:text-neutral-600 transition-colors px-3 py-2"
      >
        <RubbishIcon className="w-4 h-4" />
      </button>
    </div>
  );
}
