"use client";

import { useAwarenessUsers } from "@/collab/room";

export function Presence() {
  const { others, self } = useAwarenessUsers();

  return (
    <div className="flex items-center">
      <div className="flex [&>div]:-ml-1.5">
        {others.map((user) => (
          <Avatar key={user.clientId} src={user.avatar} name={user.name} />
        ))}
      </div>
      {self ? (
        <div className="relative ml-3 first:ml-0">
          <Avatar src={self.avatar} name={self.name} />
        </div>
      ) : null}
    </div>
  );
}

function Avatar({ src, name }: { src: string; name: string }) {
  return (
    <div
      className="shrink-0 relative rounded-full border-2 border-neutral-50"
      title={name}
    >
      {src ? (
        <img src={src} className="w-7 h-7 rounded-full" alt={name} />
      ) : (
        <div className="w-7 h-7 rounded-full bg-neutral-300" />
      )}
    </div>
  );
}
