import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { Server } from "@hocuspocus/server";
import { SQLite } from "@hocuspocus/extension-sqlite";
import { jwtVerify } from "jose";

const PORT = Number(process.env.COLLAB_PORT || 1234);
const DB =
  process.env.COLLAB_DB || "/home/colin/apps/llt-collab/data/collab.sqlite";
const SECRET = process.env.COLLAB_JWT_SECRET || "";

if (!SECRET) {
  console.error("[collab] COLLAB_JWT_SECRET is required");
  process.exit(1);
}

mkdirSync(dirname(DB), { recursive: true });

const key = new TextEncoder().encode(SECRET);

const server = new Server({
  port: PORT,
  address: "0.0.0.0",

  async onAuthenticate({ token, documentName }) {
    if (!token) throw new Error("missing token");
    let payload;
    try {
      ({ payload } = await jwtVerify(token, key));
    } catch {
      throw new Error("invalid token");
    }
    if (!payload.sub) throw new Error("invalid subject");
    console.log(`[collab] auth ok room=${documentName} user=${payload.sub}`);
    return {
      user: {
        id: String(payload.sub),
        name: String(payload.name || payload.sub),
        color: payload.color ? String(payload.color) : undefined,
      },
    };
  },

  async onConnect({ documentName, context }) {
    console.log(
      `[collab] connect room=${documentName} user=${context?.user?.id}`
    );
  },

  async onDisconnect({ documentName, context }) {
    console.log(
      `[collab] disconnect room=${documentName} user=${context?.user?.id}`
    );
  },

  async onRequest({ request, response }) {
    if (request.url === "/health") {
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(
        JSON.stringify({ status: "ok", uptime: Math.round(process.uptime()) })
      );
      return true;
    }
  },

  extensions: [
    new SQLite({
      database: DB,
    }),
  ],
});

server.listen();
console.log(`[collab] listening on 0.0.0.0:${PORT} db=${DB}`);
