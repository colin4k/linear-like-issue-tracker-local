"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loading } from "@/components/Loading";

export function IssueActions({ issueId }: { issueId: string }) {
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const [confirming, setConfirming] = useState(false);

  // Arming the button expires on its own so a stray click cannot delete later.
  useEffect(() => {
    if (!confirming) return;
    const timer = setTimeout(() => setConfirming(false), 4000);
    return () => clearTimeout(timer);
  }, [confirming]);

  async function handleDelete() {
    if (deleting) return;

    if (!confirming) {
      setConfirming(true);
      return;
    }

    setDeleting(true);

    try {
      const response = await fetch(`/api/issues?issueId=${issueId}`, {
        method: "DELETE",
      });

      if (!response.ok) {
        throw new Error(await response.text());
      }

      router.push("/");
      router.refresh();
    } catch (error) {
      console.error(error);
      window.alert("Could not delete this issue.");
      setDeleting(false);
      setConfirming(false);
    }
  }

  return (
    <>
      {deleting ? (
        <div className="inset-0 bg-neutral-100/50 fixed z-50">
          <Loading />
        </div>
      ) : null}
      <button
        className={
          confirming ? "text-red-600 text-sm font-medium" : "text-red-600 text-sm"
        }
        onClick={handleDelete}
      >
        {confirming ? "Confirm delete" : "Delete issue"}
      </button>
    </>
  );
}
