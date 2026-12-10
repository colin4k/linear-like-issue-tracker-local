"use client";

import { useMemo, useRef, useState } from "react";
import { marked } from "marked";
import sanitizeHtml from "sanitize-html";
import { RubbishIcon } from "@/icons/RubbishIcon";
import { PlusIcon } from "@/icons/PlusIcon";
import { useCollab, useRevision } from "@/collab/room";
import { addAttachment, readIssue, removeAttachment } from "@/collab/issue";
import { getIdentity } from "@/collab/identity";
import type { Attachment } from "@/collab/types";

const MAX_SIZE = 25 * 1024 * 1024;

const ACCEPT =
  ".md,.markdown,.txt,.pdf,.doc,.docx,.xls,.xlsx,.csv,.png,.jpg,.jpeg,.webp,.gif,.svg";

const IMAGE_EXT = /\.(png|jpe?g|webp|gif|svg)$/i;
const MARKDOWN_EXT = /\.(md|markdown)$/i;

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function fileIcon(name: string) {
  if (IMAGE_EXT.test(name)) return "🖼";
  if (MARKDOWN_EXT.test(name)) return "📝";
  if (/\.pdf$/i.test(name)) return "📄";
  if (/\.(docx?|odt)$/i.test(name)) return "📘";
  if (/\.(xlsx?|csv)$/i.test(name)) return "📊";
  return "📎";
}

export function Attachments({ issueId }: { issueId: string }) {
  const { doc } = useCollab();
  const revision = useRevision(doc);
  const state = useMemo(() => readIssue(doc), [doc, revision]);
  const identity = useMemo(() => getIdentity(), []);
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<Attachment | null>(null);

  async function handleFiles(files: FileList | null) {
    if (!files || files.length === 0 || !doc) return;
    setError(null);
    setUploading(true);

    try {
      for (const file of Array.from(files)) {
        if (file.size > MAX_SIZE) {
          setError(`${file.name} is larger than 25 MB`);
          continue;
        }

        const body = new FormData();
        body.append("issueId", issueId);
        body.append("file", file);
        body.append("uploadedBy", identity.id);

        const response = await fetch("/api/upload", { method: "POST", body });

        if (!response.ok) {
          const data = (await response.json().catch(() => null)) as
            | { error?: string }
            | null;
          setError(data?.error ?? `Upload failed for ${file.name}`);
          continue;
        }

        const data = (await response.json()) as { attachment: Attachment };
        addAttachment(doc, data.attachment);
      }
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div>
      <div className="flex justify-between items-center text-sm font-medium text-neutral-500">
        Attachments
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          title="Upload attachment"
        >
          <PlusIcon className="w-4 h-4" />
        </button>
      </div>

      <input
        ref={inputRef}
        type="file"
        multiple
        accept={ACCEPT}
        className="hidden"
        onChange={(event) => handleFiles(event.target.files)}
      />

      {uploading ? (
        <div className="text-xs text-neutral-500 my-2">Uploading…</div>
      ) : null}

      {error ? (
        <div className="text-xs text-red-600 my-2">{error}</div>
      ) : null}

      {state.attachments.length === 0 && !uploading ? (
        <div className="text-xs text-neutral-400 my-2">
          Drop-in support for markdown, PDF, Word, Excel and images.
        </div>
      ) : null}

      <div className="my-2 flex flex-col gap-2">
        {state.attachments.map((attachment) => (
          <div
            key={attachment.id}
            className="flex items-center justify-between gap-2 border border-neutral-200 rounded-lg bg-white shadow-sm px-3 py-2 text-sm"
          >
            <button
              type="button"
              className="flex items-center gap-2 min-w-0 text-left"
              onClick={() => setPreview(attachment)}
              title="Preview"
            >
              {IMAGE_EXT.test(attachment.name) ? (
                <img
                  src={attachment.url}
                  alt={attachment.name}
                  className="w-8 h-8 object-cover rounded border border-neutral-200"
                />
              ) : (
                <span className="text-base leading-none">
                  {fileIcon(attachment.name)}
                </span>
              )}
              <span className="truncate font-medium">{attachment.name}</span>
              <span className="text-xs text-neutral-500 shrink-0">
                {formatSize(attachment.size)}
              </span>
            </button>

            <div className="flex items-center gap-1 shrink-0">
              <a
                href={attachment.url}
                download={attachment.name}
                className="text-xs text-neutral-500 hover:text-neutral-800 px-2 py-1"
              >
                Download
              </a>
              <button
                type="button"
                onClick={() => doc && removeAttachment(doc, attachment.id)}
                className="text-neutral-400 hover:text-neutral-700 p-1"
                title="Remove attachment"
              >
                <RubbishIcon className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {preview ? (
        <PreviewDialog
          attachment={preview}
          onClose={() => setPreview(null)}
        />
      ) : null}
    </div>
  );
}

function PreviewDialog({
  attachment,
  onClose,
}: {
  attachment: Attachment;
  onClose: () => void;
}) {
  const [markdown, setMarkdown] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const isImage = IMAGE_EXT.test(attachment.name);
  const isMarkdown = MARKDOWN_EXT.test(attachment.name);

  async function loadMarkdown() {
    if (markdown !== null || loading) return;
    setLoading(true);

    try {
      const response = await fetch(attachment.url);
      const text = await response.text();
      const raw = await marked.parse(text);
      setMarkdown(
        sanitizeHtml(raw, {
          allowedTags: [
            "p",
            "br",
            "strong",
            "em",
            "s",
            "del",
            "code",
            "pre",
            "blockquote",
            "ul",
            "ol",
            "li",
            "h1",
            "h2",
            "h3",
            "h4",
            "h5",
            "h6",
            "a",
            "hr",
            "table",
            "thead",
            "tbody",
            "tr",
            "th",
            "td",
          ],
          allowedAttributes: { a: ["href", "name", "target", "rel"] },
          allowedSchemes: ["http", "https", "mailto"],
        })
      );
    } catch (error) {
      console.error(error);
      setMarkdown("<p>Could not load this file.</p>");
    } finally {
      setLoading(false);
    }
  }

  if (isMarkdown && markdown === null && !loading) {
    void loadMarkdown();
  }

  return (
    <div
      className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-8"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-xl shadow-xl max-w-4xl w-full max-h-full overflow-auto"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b px-4 h-12 sticky top-0 bg-white">
          <div className="font-medium text-sm truncate">{attachment.name}</div>
          <div className="flex items-center gap-3 text-sm">
            <a
              href={attachment.url}
              download={attachment.name}
              className="text-neutral-600 hover:text-neutral-900"
            >
              Download
            </a>
            <button
              onClick={onClose}
              className="text-neutral-500 hover:text-neutral-900 text-lg leading-none"
            >
              ×
            </button>
          </div>
        </div>

        <div className="p-6">
          {isImage ? (
            <img
              src={attachment.url}
              alt={attachment.name}
              className="max-w-full mx-auto rounded"
            />
          ) : isMarkdown ? (
            loading ? (
              <div className="text-sm text-neutral-500">Loading…</div>
            ) : (
              <div
                className="editor-styles text-sm"
                dangerouslySetInnerHTML={{ __html: markdown ?? "" }}
              />
            )
          ) : (
            <div className="text-sm text-neutral-600 flex flex-col gap-3">
              <p>In-browser preview isn’t available for this file type.</p>
              <a
                href={attachment.url}
                download={attachment.name}
                className="underline w-fit"
              >
                Download {attachment.name}
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
