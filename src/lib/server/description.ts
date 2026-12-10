import * as Y from "yjs";

/**
 * The issue body is a Lexical document stored under the shared type `root`.
 * Current @lexical/yjs versions bind `root` as a Y.XmlText whose children are
 * paragraph Y.XmlTexts carrying `__type: "paragraph"`; each paragraph starts
 * with a Y.Map `{ __type: "text" }` embed followed by the plain string.
 *
 * Rooms created by the first version of this bridge used a Y.XmlFragment with
 * XmlElement paragraphs instead. Both shapes are readable; new writes use the
 * Lexical layout, and legacy rooms keep receiving the legacy layout.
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
  if (existing instanceof Y.XmlText) return existing;
  if (existing instanceof Y.XmlFragment) return existing;
  // A remote document only materialises an AbstractType placeholder until a
  // concrete type is requested, so ask for one instead of rejecting it.
  if (existing && !(existing instanceof Y.AbstractType)) {
    const name = String(
      (existing as { constructor?: { name?: string } }).constructor?.name ?? "unknown"
    );
    throw new Error(`Unsupported description root type: ${name}`);
  }
  try {
    return doc.get("root", Y.XmlText) as Y.XmlText;
  } catch {
    return doc.get("root", Y.XmlFragment) as Y.XmlFragment;
  }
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

function legacyParagraph(text: string): Y.XmlElement {
  const paragraph = new Y.XmlElement("paragraph");
  paragraph.insert(0, [new Y.XmlText(text)]);
  return paragraph;
}

/**
 * Replaces the whole body with plain paragraphs. New rooms get the Lexical
 * layout; rooms created by the legacy writer keep the XmlFragment layout so
 * the two never mix inside one document.
 */
export function writeDescriptionText(doc: Y.Doc, text: string) {
  const blocks = splitBlocks(text);
  const root = rootType(doc);

  if (root instanceof Y.XmlFragment) {
    // Legacy layout: @lexical/yjs binds `root` as XmlText and throws when the
    // shared type already exists with a different constructor, so migrate the
    // room once instead of keeping two incompatible layouts alive.
    migrateLegacyRoot(doc);
    return writeDescriptionText(doc, text);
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

/** Drops a legacy XmlFragment root so the next get() creates a Y.XmlText. */
function migrateLegacyRoot(doc: Y.Doc) {
  doc.transact(() => {
    doc.share.delete("root");
  });
}
