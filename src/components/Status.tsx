"use client";

import { useCollab } from "@/collab/room";
import { SyncCompleteIcon } from "@/icons/SyncCompleteIcon";
import { SyncSpinnerIcon } from "@/icons/SyncSpinnerIcon";

export function Status() {
  const { status, synced, error, retry } = useCollab();

  if (error) {
    return (
      <button
        type="button"
        onClick={retry}
        title={error}
        className="flex items-center text-red-600 font-semibold gap-1.5 text-xs cursor-pointer"
      >
        <span className="w-5 h-5 flex items-center justify-center">!</span>
        Connection error · Retry
      </button>
    );
  }

  return (
    <div className="flex items-center text-gray-500 font-semibold gap-1.5 text-xs">
      {synced && status === "connected" ? (
        <SyncCompleteIcon className="w-5 h-5 opacity-80" />
      ) : (
        <SyncSpinnerIcon className="w-5 h-5 opacity-80 p-[1px] animate-spin" />
      )}
    </div>
  );
}
