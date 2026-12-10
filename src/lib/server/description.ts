import * as Y from "yjs";

/**
 * The issue body is a Lexical document stored in the `root` XmlFragment (see
 * components/Editor.tsx). These helpers convert between that document tree and
 * plain text so the MCP bridge can read and write `description` without
 * pulling Lexical into the server bundle.
 */

function textOf(node: Y.XmlText): string {
  return node.toString();
}

function walk(node: Y.XmlElement | Y.XmlText | Y.XmlHook): string {
  if (node instanceof Y.XmlText) return textOf(node);

  let out = "";
  if (node instanceof Y.XmlElement) {
    for (const child of node.toArray()) out += walk(child);
  }
  return out;
}

/** Plain-text rendering: blocks joined by blank lines, soft breaks as spaces. */
export function readDescriptionText(doc: Y.Doc): string {
  const root = doc.getXmlFragment("root");
  const blocks: string[] = [];

  for (const child of root.toArray()) {
    const text = walk(child).trim();
    if (text) blocks.push(text);
  }

  return blocks.join("\n\n");
}

function blockKey(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${Date.now().toString(36)}${rand}`;
}

/**
 * Replaces the whole body with plain paragraphs. Each paragraph carries a
 * `__lexicalKey` so the Lexical binding reuses the node instead of cloning it.
 */
export function writeDescriptionText(doc: Y.Doc, text: string) {
  const root = doc.getXmlFragment("root");
  const blocks = text
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((block) => block.replace(/\n/g, " ").trim())
    .filter(Boolean);

  doc.transact(() => {
    root.delete(0, root.length);

    if (blocks.length === 0) {
      const empty = new Y.XmlElement("paragraph");
      empty.setAttribute("__lexicalKey", blockKey());
      empty.insert(0, [new Y.XmlText("")]);
      root.insert(0, [empty]);
      return;
    }

    blocks.forEach((block, index) => {
      const paragraph = new Y.XmlElement("paragraph");
      paragraph.setAttribute("__lexicalKey", blockKey());
      const textNode = new Y.XmlText(block);
      textNode.setAttribute("__lexicalKey", blockKey());
      paragraph.insert(0, [textNode]);
      root.insert(index, [paragraph]);
    });
  });
}
