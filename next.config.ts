// This file is only needed when running this example inside the Liveblocks
// monorepo. Safe to delete if you copied this example to your own project.

import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: {
    root: __dirname,
    // yjs ships separate CJS and ESM builds. Without one canonical entry the
    // browser ends up with two Yjs copies, and a fragment created by one copy
    // cannot be encoded by the other, which silently drops every body update.
    resolveAlias: { yjs: "./node_modules/yjs/dist/yjs.cjs" },
  },
  serverExternalPackages: ["ws", "yjs", "@hocuspocus/provider"],
  allowedDevOrigins: ["*.ngrok-free.app", "*.ngrok.io", "*.loca.lt"],

  // https://nextjs.org/blog/next-16-3-instant-navigations
  cacheComponents: true,
  partialPrefetching: true,
};

export default nextConfig;
