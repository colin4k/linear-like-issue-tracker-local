"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as Y from "yjs";
import { LexicalComposer } from "@lexical/react/LexicalComposer";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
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
import { useCollab, useRevision } from "@/collab/room";
import { getIdentity } from "@/collab/identity";
import { readDescriptionMarkdown } from "@/lib/description-markdown";
import { EditorTitle } from "./EditorTitle";
import { MarkdownView } from "./MarkdownView";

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
  return (
    <LexicalComposer initialConfig={initialConfig}>
      <div className="my-6">
        <EditorTitle />
      </div>
      <DescriptionBody />
    </LexicalComposer>
  );
}

/**
 * The issue body area: read-only Markdown preview by default, Lexical on demand.
 *
 * The editor (and therefore CollaborationPlugin) is mounted for the whole
 * lifetime of the component and merely hidden while previewing. Loading it
 * conditionally would break the body: CollaborationPlugin only fills the
 * editor when it bootstraps an empty root or on a yjs update event, so
 * re-mounting with a non-empty root leaves the body blank.
 */
function DescriptionBody() {
  const [editor] = useLexicalComposerContext();
  // 正文区的 provider 桥：把 Hocuspocus 的 doc/awareness 适配成 @lexical/yjs 的 Provider
  const { doc, provider, synced } = useCollab();
  const revision = useRevision(doc);
  const [editing, setEditing] = useState(false);

  const cursorsContainerRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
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

  const showPreview = synced && !editing;
  const markdown = useMemo(
    () => (showPreview ? readDescriptionMarkdown(doc) : ""),
    [doc, revision, showPreview]
  );

  const startEditing = () => {
    setEditing(true);
    requestAnimationFrame(() => editor.focus());
  };

  // 退出编辑态：Esc + 点击正文容器外
  useEffect(() => {
    if (!editing) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setEditing(false);
    };
    const onMouseDown = (event: MouseEvent) => {
      const body = bodyRef.current;
      if (body && !body.contains(event.target as Node)) setEditing(false);
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onMouseDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onMouseDown);
    };
  }, [editing]);

  return (
    <div className="relative" ref={bodyRef}>
      {showPreview ? (
        <div className="group relative">
          {markdown.trim() ? (
            <MarkdownView text={markdown} />
          ) : (
            <button
              type="button"
              onClick={startEditing}
              className="text-left text-neutral-500"
            >
              Add description…
            </button>
          )}
          <button
            type="button"
            onClick={startEditing}
            className="absolute -top-8 right-0 opacity-0 group-hover:opacity-100 text-xs"
          >
            Edit
          </button>
        </div>
      ) : null}

      {/* 编辑器始终挂载；只读态仅隐藏，绝不卸载 */}
      <div className={showPreview ? "hidden" : "relative"}>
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
    </div>
  );
}
