"use client";

import { memo, useMemo } from "react";
import classNames from "classnames";
import { renderMarkdown } from "@/lib/markdown";

type MarkdownViewProps = { text: string; breaks?: boolean; className?: string };

export const MarkdownView = memo(function MarkdownView({
  text,
  breaks = true,
  className,
}: MarkdownViewProps) {
  const html = useMemo(() => renderMarkdown(text, { breaks }), [text, breaks]);

  if (!html) return null;

  return (
    <div
      className={classNames("md-body", className)}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
});
