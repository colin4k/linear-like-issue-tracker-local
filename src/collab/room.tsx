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
  useMemo,
  useState,
} from "react";
import { getIdentity } from "./identity";
import { ISSUE_ROOM_PREFIX } from "./issues";

export type ConnectionStatus = "connecting" | "connected" | "disconnected";

export type CollabRoomState = {
  doc: Y.Doc | null;
  provider: HocuspocusProvider | null;
  status: ConnectionStatus;
  synced: boolean;
  error: string | null;
};

const INITIAL: CollabRoomState = {
  doc: null,
  provider: null,
  status: "connecting",
  synced: false,
  error: null,
};

const CollabContext = createContext<CollabRoomState>(INITIAL);

export const COLLAB_URL =
  process.env.NEXT_PUBLIC_COLLAB_URL || "ws://localhost:1234";

async function fetchToken(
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

  useEffect(() => {
    let cancelled = false;
    let provider: HocuspocusProvider | null = null;
    let doc: Y.Doc | null = null;

    (async () => {
      const credentials = await fetchToken(name);
      if (cancelled) return;

      const token = credentials?.token;
      const url = credentials?.url || COLLAB_URL;

      doc = new Y.Doc();

      provider = new HocuspocusProvider({
        websocketProvider: new HocuspocusProviderWebsocket({
          url,
          autoConnect: false,
        }),
        url,
        name,
        document: doc,
        token: token ?? undefined,
        onStatus: ({ status }) => {
          if (cancelled) return;
          setState((prev) => ({
            ...prev,
            status: status as ConnectionStatus,
          }));
        },
        onSynced: () => {
          if (cancelled) return;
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

      // Creating the provider with an explicit websocketProvider disables its
      // automatic attach, so bind the document/socket listeners ourselves.
      provider.attach();

      // Issue rooms defer the connection to the collaboration plugin so the
      // editor is mounted before the initial sync arrives. Rooms without an
      // editor (the issue index) would otherwise sit on "Connecting…" forever.
      if (!name.startsWith(ISSUE_ROOM_PREFIX)) {
        void provider.configuration.websocketProvider?.connect();
      }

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
      });
    })();

    return () => {
      cancelled = true;
      provider?.destroy();
      doc?.destroy();
    };
  }, [name]);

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
