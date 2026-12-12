// 服务端与浏览器共用的纯函数模块，保持无指令（不写 client / server 指令）。
//
// 这里的 deltaText / legacyText 逐字迁自 src/lib/server/description.ts 原
// :14-36：服务端 route 会 import 本模块，客户端组件（Editor.tsx）也会 import，
// 依赖方向只能是一方 shared（server → shared、client → shared），
// 不能反过来让客户端 import 带写入函数与 withCollabDoc 的服务端模块。

import * as Y from "yjs";

export function deltaText(node: Y.XmlText): string {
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

export function legacyText(node: Y.XmlElement | Y.XmlText | Y.XmlHook): string {
  if (node instanceof Y.XmlText) return node.toString();

  let out = "";
  if (node instanceof Y.XmlElement) {
    for (const child of node.toArray()) out += legacyText(child);
  }
  return out;
}

const HEADING_PREFIX: Record<string, string> = {
  h1: "#",
  h2: "##",
  h3: "###",
  h4: "####",
  h5: "#####",
  h6: "######",
};

// 链接是嵌套 Y.XmlText（属性 __type:"link" / __url），deltaText 不认它（服务端纯文本契约不动），
// 因此预览读路径必须自己补 link 分支，否则链接文字整段被跳过（评审 v4 BLK-1）
function linkText(node: Y.XmlText): string {
  const label = deltaText(node); // link 内层与普通块相同：text marker + 字符串
  const url = node.getAttribute("__url");
  return url ? `[${label}](${url})` : label; // 无 __url 时只留文字，不产出空链接
}

function blockText(node: Y.XmlText): string {
  let out = "";
  for (const op of node.toDelta()) {
    const insert = op.insert;
    if (typeof insert === "string") {
      out += insert;
    } else if (insert instanceof Y.Map && insert.get("__type") === "linebreak") {
      out += "\n";
    } else if (insert instanceof Y.XmlElement) {
      out += legacyText(insert); // legacy 行内元素保留（勿丢）
    } else if (
      insert instanceof Y.XmlText &&
      insert.getAttribute("__type") === "link"
    ) {
      out += linkText(insert); // 链接文字不能丢（BLK-1）
    }
  }
  return out.replace(/\n+$/, "").trim();
}

// Y.XmlText 没有 toArray()（toArray 只属于 Y.XmlFragment）；子节点只能从 toDelta 的 embed op 里取。
// 与 src/lib/server/description.ts:122-133 的现有遍历方式一致。
// node.toDelta() 的返回类型是 any[]，回调参数在仓库 "strict": true 下会报 TS7006（评审 v5 BLK-1）；
// 故先把返回值断言成 Array<{ insert: any }> 再 map，filter 用显式类型谓词收窄，保持 childrenOf 签名不变。
const childrenOf = (node: Y.XmlText): Y.XmlText[] =>
  (node.toDelta() as Array<{ insert: any }>)
    .map((op) => op.insert)
    .filter((i): i is Y.XmlText => i instanceof Y.XmlText);

function indent(text: string, pad: string): string {
  return text
    .split("\n")
    .map((line) => (line ? pad + line : line))
    .join("\n");
}

// 只取直接字符串部分（XmlElement 归 childrenOf 处理）；linebreak 必须还原成 \n，
// 否则 listitem 内的软换行会被粘合成「- 甲乙」（评审 v3 BLK-2）；
// link 同样必须还原，否则列表项里的链接文字丢字并错位成续行（评审 v4 BLK-1）
function directText(node: Y.XmlText): string {
  let out = "";
  for (const op of node.toDelta()) {
    if (typeof op.insert === "string") {
      out += op.insert;
    } else if (
      op.insert instanceof Y.Map &&
      op.insert.get("__type") === "linebreak"
    ) {
      out += "\n";
    } else if (
      op.insert instanceof Y.XmlText &&
      op.insert.getAttribute("__type") === "link"
    ) {
      out += linkText(op.insert);
    }
  }
  return out.replace(/\n+$/, "");
}

function listItemToMarkdown(item: Y.XmlText, listType: string): string {
  let marker = "- ";
  if (listType === "number") marker = `${Number(item.getAttribute("__value")) || 1}. `;
  else if (listType === "check")
    marker = String(item.getAttribute("__checked")) === "true" ? "- [x] " : "- [ ] ";

  const inner = childrenOf(item);
  const nestedLists = inner.filter(
    (c) => String(c.getAttribute("__type") ?? "") === "list"
  );
  const own = directText(item); // direct-text 形态：own 已含链接文字
  const innerBlocks = inner
    .filter(
      (c) =>
        !nestedLists.includes(c) &&
        String(c.getAttribute("__type") ?? "") !== "link"
    )
    .map((c) => blockText(c)) // 粘贴形态：paragraph 等；link 已由 own 覆盖，勿重复
    .filter(Boolean);
  const body = [own, ...innerBlocks].filter((s) => s !== "").join("\n");

  const pad = " ".repeat(marker.length);
  const head = `${marker}${body.replace(/\n/g, "\n" + pad)}`;
  return [
    head,
    ...nestedLists.map((c) => indent(blockToMarkdown(c).trim(), pad)),
  ].join("\n");
}

function blockToMarkdown(node: Y.XmlText): string {
  const type = String(node.getAttribute("__type") ?? "paragraph");
  switch (type) {
    case "heading":
    case "h1":
    case "h2":
    case "h3":
    case "h4":
    case "h5":
    case "h6": {
      const tag =
        type === "heading" ? String(node.getAttribute("__tag") ?? "h1") : type;
      return `${HEADING_PREFIX[tag] ?? "#"} ${blockText(node)}`.trimEnd();
    }
    case "quote":
      return blockText(node)
        .split("\n")
        .map((l) => (l ? `> ${l}` : ">"))
        .join("\n");
    case "code": {
      const language = String(node.getAttribute("__language") ?? "").trim();
      return ["```" + language, deltaText(node).replace(/\n+$/, ""), "```"].join(
        "\n"
      );
    }
    case "list": {
      const listType = String(node.getAttribute("__listType") ?? "bullet");
      return childrenOf(node)
        .map((item) => listItemToMarkdown(item, listType))
        .filter(Boolean)
        .join("\n");
    }
    case "horizontalrule":
      return "---";
    default:
      return blockText(node);
  }
}

/**
 * 正文（Y.Doc 的 root）序列化为 Markdown 源文本，供只读预览渲染。
 * 与 readDescriptionText 的服务端纯文本契约分开：这里按 __type 还原块级结构，
 * 并显式处理嵌套 XmlText（链接 / listitem）。
 */
export function readDescriptionMarkdown(doc: Y.Doc | null): string {
  if (!doc) return "";

  const existing = doc.share.get("root");
  if (existing instanceof Y.XmlFragment) {
    // legacy 布局：Lexical 无法绑定，详情页编辑器本就不可用，退化为纯文本段落
    return existing
      .toArray()
      .map(legacyText)
      .map((t) => t.trim())
      .filter(Boolean)
      .join("\n\n");
  }

  const root =
    existing instanceof Y.XmlText
      ? existing
      : (doc.get("root", Y.XmlText) as unknown as Y.XmlText);
  if (!(root instanceof Y.XmlText)) return "";

  return childrenOf(root)
    .filter((child) => String(child.getAttribute("__type") ?? "") !== "text")
    .map(blockToMarkdown)
    .filter((md) => md.trim() !== "")
    .join("\n\n");
}
