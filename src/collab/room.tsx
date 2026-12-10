"use client";

import {
  HocuspocusProvider,
  HocuspocusProviderWebsocket,
} from "@hocuspocus/provider";
import * as Y from "yjs";
import {
  createContext,
  ReactNode,
  useContext,
  useEffect,
  useCallback,
  useMemo,
  useState,
} from "react";
import { getIdentity } from "./identity";

export type ConnectionStatus = "connecting" | "connected" | "disconnected";

export type CollabRoomState = {
  doc: Y.Doc | null;
  provider: HocuspocusProvider | null;
  status: ConnectionStatus;
  synced: boolean;
  error: string | null;
  /** Rebuild the room connection (used by the retry affordance). */
  retry: () => void;
};

const INITIAL: CollabRoomState = {
  doc: null,
  provider: null,
  status: "connecting",
  synced: false,
  error: null,
  retry: () => {},
};

const CollabContext = createContext<CollabRoomState>(INITIAL);

export const COLLAB_URL =
  process.env.NEXT_PUBLIC_COLLAB_URL || "ws://localhost:1234";

const TOKEN_ATTEMPTS = 3;
const SYNC_TIMEOUT_MS = 6000;
const MAX_AUTO_RETRIES = 2;

async function fetchTokenOnce(
  room: string
): Promise<{ token: string; url: string } | null> {
  try {
    const identity = getIdentity();
    const res = await fetch("/api/collab-token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        userId: identity.id,
        name: identity.name,
        color: identity.color,
        room,
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { token?: string; url?: string };
    if (!data.token) return null;

    return { token: data.token, url: data.url || COLLAB_URL };
  } catch {
    return null;
  }
}

async function fetchToken(
  room: string
): Promise<{ token: string; url: string } | null> {
  for (let attempt = 0; attempt < TOKEN_ATTEMPTS; attempt += 1) {
    const result = await fetchTokenOnce(room);
    if (result) return result;
    if (attempt < TOKEN_ATTEMPTS - 1) {
      await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
    }
  }
  return null;
}

export function CollabRoom({
  name,
  children,
  fallback = null,
}: {
  name: string;
  children: ReactNode;
  fallback?: ReactNode;
}) {
  const [state, setState] = useState<CollabRoomState>(INITIAL);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((value) => value + 1), []);

  useEffect(() => {
    let cancelled = false;
    let provider: HocuspocusProvider | null = null;
    let doc: Y.Doc | null = null;
    let watchdog: ReturnType<typeof setTimeout> | null = null;
    let synced = false;

    (async () => {
      const credentials = await fetchToken(name);
      if (cancelled) return;

      const url = credentials?.url || COLLAB_URL;
      doc = new Y.Doc();

      // Keep the socket handle: with an explicit websocketProvider the
      // document provider does not connect on its own.
      const websocketProvider = new HocuspocusProviderWebsocket({
        url,
        autoConnect: false,
      });

      provider = new HocuspocusProvider({
        websocketProvider,
        url,
        name,
        document: doc,
        token: credentials?.token,
        onStatus: ({ status }) => {
          if (cancelled) return;
          setState((prev) => ({
            ...prev,
            status: status as ConnectionStatus,
          }));
        },
        onSynced: () => {
          if (cancelled) return;
          synced = true;
          if (watchdog) {
            clearTimeout(watchdog);
            watchdog = null;
          }
          setState((prev) => ({
            ...prev,
            synced: true,
            status: "connected",
            error: null,
          }));
        },
        onAuthenticationFailed: ({ reason }) => {
          if (cancelled) return;
          setState((prev) => ({
            ...prev,
            error: `Authentication failed: ${reason}`,
          }));
        },
      });

      provider.attach();
      websocketProvider.connect();

      // If the first sync never lands (server down, wrong host, blocked
      // port) the UI would sit on "Connecting…" forever: rebuild instead.
      watchdog = setTimeout(() => {
        if (cancelled || synced) return;
        if (attempt < MAX_AUTO_RETRIES) {
          setAttempt((value) => value + 1);
          return;
        }
        setState((prev) => ({
          ...prev,
          error: `Cannot reach the collaboration server at ${url}. Check that port 1234 is reachable from this machine.`,
        }));
      }, SYNC_TIMEOUT_MS);

      const identity = getIdentity();
      provider.awareness?.setLocalStateField("user", {
        id: identity.id,
        name: identity.name,
        color: identity.color,
        avatar: identity.avatar,
      });

      setState({
        doc,
        provider,
        status: "connecting",
        synced: false,
        error: null,
        retry,
      });
    })();

    return () => {
      cancelled = true;
      if (watchdog) clearTimeout(watchdog);
      provider?.destroy();
      doc?.destroy();
    };
  }, [name, attempt, retry]);

  return (
    <CollabContext.Provider value={state}>{children}</CollabContext.Provider>
  );
}

export function useCollab() {
  return useContext(CollabContext);
}

/** Re-render counter that bumps on every Yjs update. */
export function useRevision(doc: Y.Doc | null): number {
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!doc) return;
    const handler = () => setRevision((r) => r + 1);
    doc.on("update", handler);
    doc.on("afterTransaction", handler);
    return () => {
      doc.off("update", handler);
      doc.off("afterTransaction", handler);
    };
  }, [doc]);

  return revision;
}

/** Other connected users (excluding self), from Yjs awareness. */
export function useAwarenessUsers() {
  const { provider } = useCollab();
  const [, setTick] = useState(0);

  useEffect(() => {
    const awareness = provider?.awareness;
    if (!awareness) return;
    const handler = () => setTick((t) => t + 1);
    awareness.on("change", handler);
    awareness.on("update", handler);
    return () => {
      awareness.off("change", handler);
      awareness.off("update", handler);
    };
  }, [provider]);

  return useMemo(() => {
    const awareness = provider?.awareness;
    if (!awareness) return { others: [], self: null as null | {
      id: string;
      name: string;
      color: string;
      avatar: string;
    } };

    const localId = awareness.clientID;
    const others: {
      clientId: number;
      id: string;
      name: string;
      color: string;
      avatar: string;
    }[] = [];

    let self: {
      id: string;
      name: string;
      color: string;
      avatar: string;
    } | null = null;

    awareness.getStates().forEach((raw, clientId) => {
      const state = raw as {
        user?: {
          id: string;
          name: string;
          color: string;
          avatar: string;
        };
      };
      if (!state?.user) return;
      if (clientId === localId) {
        self = state.user;
      } else {
        others.push({ clientId, ...state.user });
      }
    });

    return { others, self };
  }, [provider, provider?.awareness]);
}
