import * as Y from "yjs";
import { deltaText, legacyText } from "@/lib/description-markdown";

/**
 * The issue body is a Lexical document stored under the shared type `root`.
 * Current @lexical/yjs versions bind `root` as a Y.XmlText whose children are
 * paragraph Y.XmlTexts carrying `__type: "paragraph"`; each text run starts
 * with a Y.Map `{ __type: "text" }` embed followed by the plain string, and a
 * soft line break is a Y.Map `{ __type: "linebreak" }` embed.
 *
 * Rooms created by the first version of this bridge used a Y.XmlFragment with
 * XmlElement paragraphs instead. Those remain readable but cannot be rewritten:
 * @lexical/yjs refuses to bind an XmlFragment under `root`.
 */

type RootType = Y.XmlText | Y.XmlFragment;

/** `doc.get("root")` alone returns an untyped placeholder; ask for a concrete type. */
function rootType(doc: Y.Doc): RootType {
  const existing = doc.share.get("root");
  if (existing instanceof Y.XmlText || existing instanceof Y.XmlFragment) {
    return existing;
  }
  // A freshly loaded room only reports a placeholder; doc.get resolves it to
  // the concrete shared type.
  const created = doc.get("root", Y.XmlText) as unknown;
  if (created instanceof Y.XmlText || created instanceof Y.XmlFragment) {
    return created;
  }
  const name = String(
    (created as { constructor?: { name?: string } } | undefined)?.constructor
      ?.name ?? "unknown"
  );
  throw new Error(`Unsupported description root type: ${name}`);
}

export type DescriptionLayout = "lexical" | "legacy" | "unsupported";

type PlaceholderItem = {
  content?: { type?: unknown } | null;
  right?: PlaceholderItem | null;
};

/**
 * A room that has never been resolved in this process only exposes an
 * AbstractType placeholder, and `doc.get("root", Y.XmlText)` would silently
 * convert it — so legacy detection has to peek at the struct chain instead.
 *
 * Walk the whole chain rather than just the first struct: deleting the first
 * paragraph (a common edit in legacy rooms) leaves a ContentDeleted tombstone
 * at `_start`, and stopping there would misread the room as the Lexical
 * layout and let a legacy body be overwritten. ContentDeleted carries no
 * `type`, which is what distinguishes it from an actual content struct.
 */
function placeholderLayout(doc: Y.Doc): DescriptionLayout {
  const holder = doc.share.get("root") as { _start?: PlaceholderItem | null } | undefined;
  let item = holder?._start ?? null;

  let sawTombstone = false;

  while (item) {
    const type = item.content?.type;
    if (type instanceof Y.XmlElement) return "legacy";
    // A Lexical room stores each paragraph as an embedded Y.XmlText, so this
    // has to be recognised before the generic AbstractType branch.
    if (type instanceof Y.XmlText) return "lexical";
    if (type instanceof Y.AbstractType) return "unsupported";
    // Any other content type means this placeholder is not an XmlFragment
    // holding paragraphs; refuse instead of guessing.
    if (type !== undefined) return "unsupported";
    sawTombstone = true;
    item = item.right ?? null;
  }

  // A legacy room whose paragraphs were all deleted keeps only tombstones;
  // calling it the Lexical layout would let a write rewrite the room.
  return sawTombstone ? "unsupported" : "lexical";
}

/**
 * Layout of the stored body; callers can refuse writes to legacy rooms.
 * Call it before ANY `doc.get("root", …)`: resolving the placeholder converts
 * it to a Y.XmlText, after which this function can no longer tell the two
 * layouts apart.
 */
export function getDescriptionLayout(doc: Y.Doc): DescriptionLayout {
  const existing = doc.share.get("root");
  if (existing instanceof Y.XmlText) return "lexical";
  if (existing instanceof Y.XmlFragment) return "legacy";
  if (existing) return placeholderLayout(doc);
  return "lexical";
}

/** Plain-text rendering: blocks joined by blank lines. */
export function readDescriptionText(doc: Y.Doc): string {
  const root = rootType(doc);

  if (root instanceof Y.XmlText) {
    const blocks: string[] = [];
    for (const op of root.toDelta()) {
      const insert = op.insert as unknown;
      if (insert instanceof Y.XmlText) {
        const text = deltaText(insert).trim();
        if (text) blocks.push(text);
      } else if (insert instanceof Y.XmlElement) {
        const text = legacyText(insert).trim();
        if (text) blocks.push(text);
      } else if (typeof insert === "string") {
        const text = insert.trim();
        if (text) blocks.push(text);
      }
    }
    return blocks.join("\n\n");
  }

  if (root instanceof Y.XmlFragment) {
    const blocks: string[] = [];
    for (const child of root.toArray()) {
      const text = legacyText(child).trim();
      if (text) blocks.push(text);
    }
    return blocks.join("\n\n");
  }

  return "";
}

const LINE_BREAK_TYPE = "linebreak";

export function splitBlocks(text: string): string[] {
  return text
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((block) => block.replace(/\n+$/, "").trim()) // 只去首尾，不再压平块内换行
    .filter(Boolean);
}

function lexicalParagraph(text: string): Y.XmlText {
  const paragraph = new Y.XmlText();
  paragraph.setAttribute("__type", "paragraph");

  // 每个文本 run 前都要补 text marker，与真实 @lexical/yjs 写入形态一致：
  // [MAP{text},"段落一",MAP{linebreak},MAP{text},"段落二"]
  // 只在 index 0 补一次会让 linebreak 之后的裸字符串在绑定同步时被删掉（评审 v3 BLK-1）
  let index = 0;
  text.split("\n").forEach((part, i) => {
    if (i > 0) {
      const br = new Y.Map<string>();
      br.set("__type", LINE_BREAK_TYPE);
      paragraph.insertEmbed(index, br); // 软换行：Y.Map{__type:"linebreak"}
      index += 1;
    }
    const marker = new Y.Map<string>();
    marker.set("__type", "text");
    paragraph.insertEmbed(index, marker);
    index += 1;
    if (part === "") return;
    paragraph.insert(index, part);
    index += part.length;
  });

  return paragraph;
}

/**
 * Replaces the whole body with plain paragraphs in the Lexical layout.
 * Legacy XmlFragment rooms are read-only: rewriting them would either corrupt
 * the shared type or leave @lexical/yjs unable to bind, so refuse instead.
 */
export function writeDescriptionText(doc: Y.Doc, text: string) {
  // Run this before rootType(): resolving the placeholder turns it into a
  // Y.XmlText and makes the legacy shape undetectable afterwards.
  const layout = getDescriptionLayout(doc);
  if (layout !== "lexical") {
    throw new Error(`Issue body uses the ${layout} layout and cannot be rewritten`);
  }

  const segments = splitBlocks(text);
  const root = rootType(doc);

  if (!(root instanceof Y.XmlText)) {
    throw new Error("Issue body uses the legacy layout and cannot be rewritten");
  }

  // An empty body keeps one empty paragraph: a root without children looks
  // like a deleted legacy fragment and would lock further writes behind 409.
  const blocks = segments.length > 0 ? segments : [""];

  doc.transact(() => {
    root.delete(0, root.length);
    blocks.forEach((block, index) =>
      (root as unknown as { insertEmbed(i: number, content: unknown): void }).insertEmbed(
        index,
        lexicalParagraph(block)
      )
    );
  });
}
