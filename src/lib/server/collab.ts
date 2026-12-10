import {
  HocuspocusProvider,
  HocuspocusProviderWebsocket,
} from "@hocuspocus/provider";
import { SignJWT } from "jose";
import WebSocketClient from "ws";
import * as Y from "yjs";

export const COLLAB_URL = process.env.COLLAB_URL || "ws://127.0.0.1:1234";

function getSecret() {
  const secret = process.env.COLLAB_JWT_SECRET;
  if (!secret) throw new Error("COLLAB_JWT_SECRET is not configured");
  return new TextEncoder().encode(secret);
}

async function mintToken(userId: string) {
  return new SignJWT({ name: "server" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(getSecret());
}

/**
 * Opens a short-lived direct connection to a Hocuspocus room, runs `fn`
 * against the shared document, waits for the update to be flushed, then
 * closes the connection.
 */
export async function withCollabDoc<T>(
  room: string,
  fn: (doc: Y.Doc) => T
): Promise<T> {
  const doc = new Y.Doc();
  const token = await mintToken("server");

  const websocketProvider = new HocuspocusProviderWebsocket({
    url: COLLAB_URL,
    // The browser WebSocket built into Node (undici) fails the upgrade
    // handshake against Hocuspocus, so use the `ws` implementation.
    WebSocketPolyfill: WebSocketClient as unknown as never,
  });

  const provider = new HocuspocusProvider({
    websocketProvider,
    name: room,
    document: doc,
    token,
  });

  // When an explicit websocketProvider is supplied the provider does not
  // attach itself, so it never receives synced/message events.
  provider.attach();

  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timed out connecting to room "${room}"`));
    }, 8000);

    provider.on("synced", () => {
      clearTimeout(timer);
      resolve();
    });
    provider.on("authenticationFailed", () => {
      clearTimeout(timer);
      reject(new Error(`Authentication failed for room "${room}"`));
    });
  });

  let result: T;
  try {
    result = await fn(doc);

    // Wait until the server has acknowledged every local update, otherwise the
    // document is unloaded before the change reaches the persistence layer.
    const deadline = Date.now() + 8000;
    while (provider.unsyncedChanges && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  } finally {
    provider.destroy();
    websocketProvider.destroy();
    doc.destroy();
  }

  return result;
}
