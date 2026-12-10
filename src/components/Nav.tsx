"use client";

import Link from "next/link";
import classNames from "classnames";
import { usePathname, useRouter } from "next/navigation";
import { CreateIcon } from "@/icons/CreateIcon";
import { MyIssuesIcon } from "@/icons/MyIssuesIcon";
import { InboxIcon } from "@/icons/InboxIcon";
import { useEffect, useState } from "react";
import { Loading } from "@/components/Loading";
import { getIdentity } from "@/collab/identity";
import type { UserInfo } from "@/collab/types";

export function Nav() {
  const pathname = usePathname();
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [user, setUser] = useState<UserInfo | null>(null);

  useEffect(() => {
    setUser(getIdentity());
  }, []);

  async function handleCreate() {
    setCreating(true);
    try {
      const response = await fetch("/api/issues", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ authorId: user?.id ?? "" }),
      });

      if (!response.ok) {
        throw new Error(await response.text());
      }

      const { issueId } = (await response.json()) as { issueId: string };
      router.push(`/issue/${issueId}`);
    } catch (error) {
      console.error(error);
      setCreating(false);
    }
  }

  return (
    <div>
      {creating ? (
        <div className="inset-0 bg-neutral-100/50 fixed z-50">
          <Loading />
        </div>
      ) : null}
      <div className="text-sm font-semibold p-2 pr-0 flex justify-between items-center mb-2">
        <Link href="/" className="flex items-center gap-1.5">
          <span className="w-28 text-black font-semibold">LLT</span>
        </Link>
        <button
          onClick={handleCreate}
          className="bg-white rounded-lg p-1.5 shadow-sm border border-neutral-200 text"
          title="Create issue"
        >
          <CreateIcon className="w-4 h-4" />
        </button>
      </div>

      <Link href="/">
        <div
          className={classNames(
            "flex items-center justify-between gap-2 w-full text-sm text-neutral-700 font-semibold p-2 rounded text-left hover:bg-neutral-200",
            { "bg-neutral-200": pathname === "/" }
          )}
        >
          <span className="flex items-center gap-2">
            <MyIssuesIcon className="w-4 h-4" />
            Issues
          </span>
        </div>
      </Link>

      <Link href="/inbox">
        <div
          className={classNames(
            "flex items-center justify-between gap-2 w-full text-sm text-neutral-700 font-semibold p-2 rounded text-left hover:bg-neutral-200",
            { "bg-neutral-200": pathname === "/inbox" }
          )}
        >
          <span className="flex items-center gap-2">
            <InboxIcon className="w-4 h-4" />
            Inbox
          </span>
        </div>
      </Link>

      {user ? (
        <div className="mt-4 px-2 flex items-center gap-2 text-xs text-neutral-600">
          <img
            src={user.avatar}
            alt={user.name}
            className="w-6 h-6 rounded-full"
          />
          <span className="truncate font-medium">{user.name}</span>
        </div>
      ) : null}
    </div>
  );
}
