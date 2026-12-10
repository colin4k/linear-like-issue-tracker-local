"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import {
  $getSelection,
  $isRangeSelection,
  COMMAND_PRIORITY_NORMAL,
  KEY_ARROW_UP_COMMAND,
} from "lexical";
import { useCollab, useRevision } from "@/collab/room";
import { readIssue, setTitle } from "@/collab/issue";

export function EditorTitle() {
  const { doc } = useCollab();
  const revision = useRevision(doc);
  const state = useMemo(() => readIssue(doc), [doc, revision]);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [editor] = useLexicalComposerContext();

  const handler = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      if (!doc) return;
      setTitle(doc, e.target.value);
    },
    [doc]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "ArrowDown") {
        setTimeout(() => editor._rootElement?.focus());
      }
    },
    [editor]
  );

  useEffect(() => {
    return editor.registerCommand(
      KEY_ARROW_UP_COMMAND,
      () => {
        const selection = $getSelection();
        if ($isRangeSelection(selection) && selection.isCollapsed()) {
          const topElement = selection.anchor
            .getNode()
            .getTopLevelElementOrThrow();
          const firstChild = topElement.getParentOrThrow().getFirstChild();

          if (topElement.is(firstChild) && selection.anchor.offset === 0) {
            inputRef.current?.focus();
            return true;
          }
        }
        return false;
      },
      COMMAND_PRIORITY_NORMAL
    );
  }, [editor]);

  return (
    <input
      ref={inputRef}
      type="text"
      value={state.title}
      onChange={handler}
      onKeyDown={handleKeyDown}
      placeholder="Issue title"
      className="outline-none block w-full text-2xl font-bold bg-transparent"
    />
  );
}
