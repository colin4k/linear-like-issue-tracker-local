"use client";

import { ReactNode } from "react";
import { Nav } from "@/components/Nav";

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-row h-full">
      <nav className="p-2 w-[200px] xl:w-[250px]">
        <Nav />
      </nav>
      <main className="m-2 border flex-grow bg-neutral-50 rounded overflow-hidden">
        {children}
      </main>
    </div>
  );
}
