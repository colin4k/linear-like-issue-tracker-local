"use client";

import { useCallback, useMemo, useRef } from "react";
import * as Y from "yjs";
import { LexicalComposer } from "@lexical/react/LexicalComposer";
import { RichTextPlugin } from "@lexical/react/LexicalRichTextPlugin";
import { ContentEditable } from "@lexical/react/LexicalContentEditable";
import { LexicalErrorBoundary } from "@lexical/react/LexicalErrorBoundary";
import { CollaborationPlugin } from "@lexical/react/LexicalCollaborationPlugin";
import { ListPlugin } from "@lexical/react/LexicalListPlugin";
import { LinkPlugin } from "@lexical/react/LexicalLinkPlugin";
import { HistoryPlugin } from "@lexical/react/LexicalHistoryPlugin";
import { MarkdownShortcutPlugin } from "@lexical/react/LexicalMarkdownShortcutPlugin";
import { HorizontalRuleNode } from "@lexical/react/LexicalHorizontalRuleNode";
import { TRANSFORMERS } from "@lexical/markdown";
import { HeadingNode, QuoteNode } from "@lexical/rich-text";
import { ListNode, ListItemNode } from "@lexical/list";
import { LinkNode } from "@lexical/link";
import { CodeNode } from "@lexical/code";
import type { Provider } from "@lexical/yjs";
import { useCollab } from "@/collab/room";
import { getIdentity } from "@/collab/identity";
import { EditorTitle } from "./EditorTitle";

const initialConfig = {
  namespace: "IssueDescription",
  nodes: [
    HorizontalRuleNode,
    CodeNode,
    LinkNode,
    ListNode,
    ListItemNode,
    HeadingNode,
    QuoteNode,
  ],
  onError: (error: unknown) => {
    console.error(error);
    throw error;
  },
  theme: {
    text: {
      underline: "lexical-underline",
      strikethrough: "lexical-strikethrough",
    },
  },
};

export function Editor() {
  const { provider, synced } = useCollab();

  const cursorsContainerRef = useRef<HTMLDivElement>(null);
  const identity = useMemo(() => getIdentity(), []);

  const providerFactory = useCallback(
    (id: string, docMap: Map<string, Y.Doc>): Provider => {
      if (!provider) {
        throw new Error("Collaboration provider is not ready");
      }

      // Reuse the already-created Hocuspocus document so the editor binds to
      // the exact same Yjs doc that the websocket provider syncs.
      docMap.set(id, provider.document);

      // Lexical speaks Yjs events ("sync", "update", "awareness"); Hocuspocus
      // emits "synced" and "update". Without this bridge the editor never
      // considers itself bound and silently keeps content in local state.
      const awareness = provider.awareness;
      const syncListeners = new Set<(synced: boolean) => void>();
      const emitSync = (value: boolean) => {
        syncListeners.forEach((listener) => listener(value));
      };

      provider.on("synced", () => emitSync(true));
      provider.on("status", ({ status }: { status: string }) =>
        emitSync(status === "connected")
      );

      return {
        awareness: awareness as unknown as Provider["awareness"],
        connect: () => {
          // HocuspocusProvider.connect() does not drive an externally supplied
          // websocketProvider, so talk to the socket directly.
          void provider.configuration.websocketProvider?.connect();
        },
        disconnect: () => provider.disconnect(),
        on: (type: string, callback: (...args: never[]) => void) => {
          if (type === "sync") {
            syncListeners.add(callback as unknown as (s: boolean) => void);
            if (provider.synced) {
              callback(true as never);
            }
            return;
          }

          if (type === "awareness") {
            awareness?.on("update", callback as never);
            return;
          }

          provider.on("update", callback as never);
        },
        off: (type: string, callback: (...args: never[]) => void) => {
          if (type === "sync") {
            syncListeners.delete(callback as unknown as (s: boolean) => void);
            return;
          }

          if (type === "awareness") {
            awareness?.off("update", callback as never);
            return;
          }

          provider.off("update", callback as never);
        },
      };
    },
    [provider]
  );

  return (
    <LexicalComposer initialConfig={initialConfig}>
      <div className="my-6">
        <EditorTitle />
      </div>
      <div className="relative">
        <div
          ref={cursorsContainerRef}
          className="absolute inset-0 pointer-events-none overflow-hidden"
        />
        {provider ? (
          <CollaborationPlugin
            id="main"
            providerFactory={providerFactory}
            shouldBootstrap
            username={identity.name}
            cursorColor={identity.color}
            cursorsContainerRef={cursorsContainerRef}
          />
        ) : null}
        <RichTextPlugin
          contentEditable={
            <ContentEditable className="outline-none editor-styles min-h-[24px]" />
          }
          placeholder={
            <div className="absolute top-0 left-0 pointer-events-none text-neutral-500 whitespace-nowrap">
              Start typing here…
            </div>
          }
          ErrorBoundary={LexicalErrorBoundary}
        />
        <ListPlugin />
        <LinkPlugin />
        <HistoryPlugin />
        <MarkdownShortcutPlugin transformers={TRANSFORMERS} />
      </div>
    </LexicalComposer>
  );
}
