import * as Y from "yjs";

/**
 * The issue body is a Lexical document stored under the shared type `root`.
 * Current @lexical/yjs versions bind `root` as a Y.XmlText whose children are
 * paragraph Y.XmlTexts carrying `__type: "paragraph"`; each paragraph starts
 * with a Y.Map `{ __type: "text" }` embed followed by the plain string.
 *
 * Rooms created by the first version of this bridge used a Y.XmlFragment with
 * XmlElement paragraphs instead. Those remain readable but cannot be rewritten:
 * @lexical/yjs refuses to bind an XmlFragment under `root`.
 */

function deltaText(node: Y.XmlText): string {
  let out = "";
  for (const op of node.toDelta()) {
    if (typeof op.insert === "string") {
      out += op.insert;
    } else if (op.insert instanceof Y.Map) {
      if (op.insert.get("__type") === "linebreak") out += "\n";
    } else if (op.insert instanceof Y.XmlElement) {
      out += legacyText(op.insert);
    }
  }
  return out;
}

function legacyText(node: Y.XmlElement | Y.XmlText | Y.XmlHook): string {
  if (node instanceof Y.XmlText) return node.toString();

  let out = "";
  if (node instanceof Y.XmlElement) {
    for (const child of node.toArray()) out += legacyText(child);
  }
  return out;
}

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

/**
 * A room that has never been resolved in this process only exposes an
 * AbstractType placeholder, and `doc.get("root", Y.XmlText)` would silently
 * convert it — so legacy detection has to peek at the first struct instead.
 */
function placeholderLayout(doc: Y.Doc): DescriptionLayout {
  const holder = doc.share.get("root") as
    | { _start?: { content?: unknown } | null }
    | undefined;
  const content = holder?._start?.content;
  if (content && (content as { constructor?: { name?: string } })?.constructor?.name === "ContentType") {
    const type = (content as { type?: unknown }).type;
    if (type instanceof Y.XmlElement) return "legacy";
  }
  // ContentString / ContentEmbed / unknown: the Lexical layout.
  return "lexical";
}

/** Layout of the stored body; callers can refuse writes to legacy rooms. */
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

function splitBlocks(text: string): string[] {
  return text
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((block) => block.replace(/\n/g, " ").trim())
    .filter(Boolean);
}

function lexicalParagraph(text: string): Y.XmlText {
  const paragraph = new Y.XmlText();
  paragraph.setAttribute("__type", "paragraph");
  const marker = new Y.Map<string>();
  marker.set("__type", "text");
  paragraph.insertEmbed(0, marker);
  if (text) paragraph.insert(1, text);
  return paragraph;
}

/**
 * Replaces the whole body with plain paragraphs in the Lexical layout.
 * Legacy XmlFragment rooms are read-only: rewriting them would either corrupt
 * the shared type or leave @lexical/yjs unable to bind, so refuse instead.
 */
export function writeDescriptionText(doc: Y.Doc, text: string) {
  const blocks = splitBlocks(text);
  const root = rootType(doc);

  if (!(root instanceof Y.XmlText)) {
    throw new Error("Issue body uses the legacy layout and cannot be rewritten");
  }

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
