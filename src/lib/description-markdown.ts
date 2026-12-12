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

// ---- 读路径：历史压平块识别（P0）+ 行内格式透出（P1），本 issue 修复 ----
// 位定义：1 bold / 2 italic / 4 strikethrough / 8 underline（暂不渲染）/ 16 inline-code
// 来源：lexical TextFormat（node_modules/lexical/Lexical.dev.mjs:104-110）
//
// 行内格式直接产 HTML 标签，不拼 Markdown 定界符：CJK 正文里 `甲**~~乙~~**`
// 不满足 CommonMark 的左翼/右翼定界符条件，marked 会输出字面 `**`（加粗失效）；
// 相邻 run 的关闭串与开启串同字符相接（`****`）同理。HTML 标签无此歧义，
// src/lib/markdown.ts:9-16 的 sanitize 白名单已含 strong/em/del/code。
const FORMAT_MARKS: ReadonlyArray<[number, string]> = [
  [1, "<strong>"],
  [2, "<em>"],
  [4, "<del>"],
  [16, "<code>"],
];

const FORMAT_CLOSE: Readonly<Record<string, string>> = {
  "<strong>": "</strong>",
  "<em>": "</em>",
  "<del>": "</del>",
  "<code>": "</code>",
};

// 行内 code 的文本必须最小转义：产裸标签后 `<` 紧跟字母/斜杠会被解析成标签开头，
// 吞掉 `</code>` 及其后文本（`a<b` 会丢字）。只作用于 code 内的文本，其余分支保持原样。
function escapeInlineCode(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

// 历史写入端把块内换行压成空格，「## 标题 + 正文」因此挤进同一段；读路径据此降级为正文。
const PSEUDO_HEADING_RE = /^(#{1,6})\s+(\S[\s\S]*)$/;
const PSEUDO_HEADING_LIMIT = 24; // 实测真标题 ≤9 字、压平块 ≥39 字
const TITLE_WORD_WITH_BODY = /^[^\s]{2,12}\s+\S/; // 「标题词 + 空白 + 正文」
const TITLE_WORD_WITH_COLON = /^[^\s]{2,12}[：:]\s*\S/; // 「标题词 + 冒号 + 正文」

function demotePseudoHeading(text: string): string | null {
  if (text.includes("\n")) return null; // 干净数据：标题标记后仍有软换行，交给 marked 正常解析
  const m = PSEUDO_HEADING_RE.exec(text);
  if (!m) return null; // 不以标题标记开头：普通正文
  const body = m[2];
  // 段落形态的真标题：标题词 + 末尾括注，或 标题词 + 冒号 + 短值（≤24 字）不降级
  const titleShape =
    body.length <= PSEUDO_HEADING_LIMIT &&
    (/^[^\s]{1,12}[（(][^）)]{0,20}[）)]$/.test(body) ||
      (function () {
        const cm = /^[^\s]{2,12}[：:]\s*(\S[\s\S]*)$/.exec(body);
        return !!(cm && cm[1].length <= 24);
      })());

  const flattened =
    !titleShape &&
    (body.length > PSEUDO_HEADING_LIMIT ||
      TITLE_WORD_WITH_BODY.test(body) ||
      TITLE_WORD_WITH_COLON.test(body));
  return flattened ? body.trim() : null; // 取捕获组，等价于去掉 "## "，避免多空白切片问题
}

// 链接是嵌套 Y.XmlText（属性 __type:"link" / __url），deltaText 不认它（服务端纯文本契约不动），
// 因此预览读路径必须自己补 link 分支，否则链接文字整段被跳过（评审 v4 BLK-1）
function linkText(node: Y.XmlText): string {
  const label = deltaText(node); // link 内层与普通块相同：text marker + 字符串
  const url = node.getAttribute("__url");
  return url ? `[${label}](${url})` : label; // 无 __url 时只留文字，不产出空链接
}

function blockText(node: Y.XmlText): string {
  let out = "";
  let format = 0;
  let open: string[] = [];
  // format 状态机：进入 run 开标签，format 变化 / 换行 / 链接 / 块结束先关闭，
  // 避免相邻同格式 run 重复包裹；open 按 FORMAT_MARKS 顺序 push（外层先入队），
  // closeFormat 从末尾逆序弹出，多标记才不会交叉成 <strong><del>x</strong></del>。
  const closeFormat = () => {
    for (let i = open.length - 1; i >= 0; i--) out += FORMAT_CLOSE[open[i]];
    open = [];
  };
  const openFormat = (next: number) => {
    for (const [bit, mark] of FORMAT_MARKS) {
      if (next & bit) {
        open.push(mark);
        out += mark;
      }
    }
  };
  for (const op of node.toDelta()) {
    const insert = op.insert;
    if (typeof insert === "string") {
      out += (format & 16) !== 0 ? escapeInlineCode(insert) : insert; // 行内码文本转义（其余原样）
    } else if (insert instanceof Y.Map) {
      const kind = insert.get("__type");
      if (kind === "text") {
        const next = Number(insert.get("__format") ?? 0) || 0;
        if (next !== format) {
          closeFormat();
          format = next;
          openFormat(next);
        }
      } else if (kind === "linebreak") {
        closeFormat();
        format = 0;
        out += "\n";
      }
    } else if (insert instanceof Y.XmlElement) {
      closeFormat();
      format = 0;
      out += legacyText(insert); // legacy 行内元素保留（勿丢）
    } else if (
      insert instanceof Y.XmlText &&
      insert.getAttribute("__type") === "link"
    ) {
      closeFormat();
      format = 0;
      out += linkText(insert); // 链接文字不能丢（BLK-1）
    }
  }
  closeFormat();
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
  let format = 0;
  let open: string[] = [];
  // 与 blockText 逐行一致的状态机（列表项内文同样要加粗生效）
  const closeFormat = () => {
    for (let i = open.length - 1; i >= 0; i--) out += FORMAT_CLOSE[open[i]];
    open = [];
  };
  const openFormat = (next: number) => {
    for (const [bit, mark] of FORMAT_MARKS) {
      if (next & bit) {
        open.push(mark);
        out += mark;
      }
    }
  };
  for (const op of node.toDelta()) {
    if (typeof op.insert === "string") {
      out += (format & 16) !== 0 ? escapeInlineCode(op.insert) : op.insert;
    } else if (op.insert instanceof Y.Map) {
      const kind = op.insert.get("__type");
      if (kind === "text") {
        const next = Number(op.insert.get("__format") ?? 0) || 0;
        if (next !== format) {
          closeFormat();
          format = next;
          openFormat(next);
        }
      } else if (kind === "linebreak") {
        closeFormat();
        format = 0;
        out += "\n";
      }
    } else if (
      op.insert instanceof Y.XmlText &&
      op.insert.getAttribute("__type") === "link"
    ) {
      closeFormat();
      format = 0;
      out += linkText(op.insert);
    }
  }
  closeFormat();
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
    default: {
      const text = blockText(node);
      // 历史压平块（「## 标题 + 正文」挤在同一段）降级为正文，只改渲染不改数据
      const demoted = demotePseudoHeading(text);
      return demoted === null ? text : demoted;
    }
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
