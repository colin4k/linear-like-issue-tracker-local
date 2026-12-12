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

// ---- 历史压平块的读时还原（issue 5wujuuqoa）----
// 90d2dc8 之前的写入端 splitBlocks 把块内换行换成空格，两类结构因此失效：
//   1. `## 标题 + 正文` 挤成一行 → 0bd2040 已降级为正文（不再整段加粗）；
//   2. `- ` / `1. ` / `- [ ]` 与正文挤成一行 → marked 只能当字面文本（本 issue）。
// 本函数只在「块内完全没有 \n」时工作：含 linebreak embed 的干净数据逐字节不变；
// 幂等性由同一条判断保证——已注入换行的文本再进来直接返回 null。

// 建单模板与设计稿模板里的段落标题词（模板是封闭集，压平块首只会是这些词）。
// 用封闭白名单而不是「短词就升标题」，避免把 `用户主要做…` 这类正文首词误升标题。
// 【白名单冻结】任何增删词都会改动干净 issue 的渲染结果（实测加 `app` 使 6zxeudzpel
// h2 6→7、加 `LLT` 使 qoubu0i h2 4→5，sha256 随之改变），变更前必须重跑逐字节比对。
const DEFLATTEN_HEADING_WORDS: ReadonlySet<string> = new Set([
  // 刻意不含 `涉及端` / `标签` 这类「键：短值」元数据行：
  // 它们是 87gdrhpgep 已有的 `涉及端：llt-local`，升标题会平白多出第 5 个 h2。
  "背景", "目标", "期望行为", "验收标准", "复现步骤", "技术提示",
  "风险", "备注", "根因", "影响范围", "技术方案", "反例集", "风险点", "不做的事",
  "边界", "已锁定决策", "可执行验收", "前置条件", "环境", "步骤", "结论", "变更点",
  "测试", "部署说明", "参考", "附注", "现状", "问题", "现象", "预期", "实际",
  "需求", "动机", "方案", "补充", "已知问题", "阻塞项",
]);

// 只有句末标点之后的 ` - ` / `1. ` 才算列表起点：`改： - ` 是列表，`区间 10 - 20` 不是
// （后者还要求标记两侧都是空白，见 scanFlatMarkers 的 prev 检查）。
const SENTENCE_END = /[：:。；;！!？?]/;

// 不用 sticky 正则（tsconfig target 是 es5，/y 会报 TS1501），改为原位手写前缀判定。
// 任务框必须优先于无序列表，否则 `- [ ] ` 会被 `- ` 抢先吃掉。
const TASK_PREFIXES = ["- [ ] ", "- [x] ", "- [X] "];

type FlatMarker = {
  at: number; // 标记起始下标
  indent: number; // 标记前的连续空格数（保留原嵌套深度）
  kind: "task" | "ul" | "ol";
  n: number; // 有序编号（其余为 0）
  textStart: number; // 标记之后的正文起点
};

function scanFlatMarkers(s: string): FlatMarker[] {
  const out: FlatMarker[] = [];
  for (let i = 0; i < s.length; i++) {
    // 标记必须紧跟空白或位于块首：`10-20` / `a-b` / `v1.2-x` 都不命中
    if (i > 0 && !/\s/.test(s[i - 1])) continue;
    // 单空格是「正文 / 标点」与标记之间的分隔空白（`改： - `），不是缩进；
    // ≥2 个空格才是原嵌套列表的缩进（j8x4lsqc 的 `覆盖：    - 项目定位` 是 4 个）。
    let spaces = 0;
    for (let j = i - 1; j >= 0 && s[j] === " "; j--) spaces++;
    const indent = spaces >= 2 ? spaces : 0;

    const task = TASK_PREFIXES.find((p) => s.startsWith(p, i));
    if (task) {
      out.push({ at: i, indent, kind: "task", n: 0, textStart: i + task.length });
      i += task.length - 1;
      continue;
    }
    if (s.startsWith("- ", i)) {
      out.push({ at: i, indent, kind: "ul", n: 0, textStart: i + 2 });
      i += 1;
      continue;
    }
    // 有序标记：1–2 位数字 + "." + 空白（更长数字如 `20261211.1` 天然不落进来）
    let d = 0;
    while (d < 2 && i + d < s.length && s[i + d] >= "0" && s[i + d] <= "9") d++;
    if (
      d > 0 &&
      s[i + d] === "." &&
      i + d + 1 < s.length &&
      /\s/.test(s[i + d + 1])
    ) {
      out.push({
        at: i,
        indent,
        kind: "ol",
        n: Number(s.slice(i, i + d)),
        textStart: i + d + 2,
      });
      i += d + 1;
    }
  }
  return out;
}

// 有序列表的编号链条必须「从 1 起、逐项 +1、长度 ≥2」：`第 1. 章`（单点）、
// `见 3. 2 节`（不从 1 起）因此都不成立。任一条链不合法就整块不切，
// 宁可不还原也不产出半截结构。
function olChainsValid(markers: FlatMarker[]): boolean {
  const next = new Map<number, number>(); // indent -> 期望的下一个编号
  for (const m of markers) {
    if (m.kind !== "ol") continue;
    const expect = next.get(m.indent);
    if (expect === undefined) {
      if (m.n !== 1) return false; // 必须从 1 起
      next.set(m.indent, 2);
    } else {
      if (m.n !== expect) return false; // 必须逐项 +1
      next.set(m.indent, expect + 1);
    }
  }
  let ok = true;
  next.forEach((n) => {
    if (n < 3) ok = false; // 只有 1 项：不算列表
  });
  if (!ok) return false;
  return true;
}

// 区间保护：`10 - 20` / `100 - 200` 两侧都是数字，不当作无序列表标记。
// 只对 `- ` 生效——任务框（`- [ ] `）与有序标记不会命中这个形态。
function looksLikeDigitRange(s: string, at: number): boolean {
  let l = at - 1;
  while (l >= 0 && s[l] === " ") l--;
  let r = at + 2;
  while (r < s.length && s[r] === " ") r++;
  const isDigit = (c: string | undefined) => !!c && c >= "0" && c <= "9";
  return isDigit(s[l]) && isDigit(s[r]);
}

// 起点判据 = 块首 或 紧跟在句末标点之后。另外三条保守约束：
//   1. 起点不在块首时，块内必须有 ≥2 个标记——`区间如下： 10 - 20` 只有 1 个，不切；
//   2. 有序列表的编号链必须合法（见 olChainsValid），单点 `1. ` 不拆；
//   3. 数字区间不参与切分（looksLikeDigitRange）。
// 判据的实际执行顺序是 P4（区间保护）→ P3（起点句末标点）→ P5（有序链校验）→ P6（<2 不切），
// 与设计稿 §5.2 的表序（P3 在前）不同：区间保护先做，`区间如下： 0 - 100` 这类
// 「前面恰好是冒号」的形态才不会先被 P3 接受。
function acceptFlatMarkers(s: string, all: FlatMarker[]): FlatMarker[] {
  const out: FlatMarker[] = [];
  for (const m of all) {
    if (m.kind === "ul" && looksLikeDigitRange(s, m.at)) continue;
    if (out.length === 0) {
      if (m.at === 0) {
        out.push(m);
        continue;
      }
      let k = m.at - 1;
      while (k >= 0 && s[k] === " ") k--;
      if (k >= 0 && SENTENCE_END.test(s[k])) out.push(m);
      continue;
    }
    const prev = out[out.length - 1];
    if (s.slice(prev.textStart, m.at).trim() === "") continue; // 空项丢弃
    if (m.kind === "ol") {
      let base: FlatMarker | undefined;
      for (let j = out.length - 1; j >= 0; j--) {
        if (out[j].kind === "ol" && out[j].indent === m.indent) {
          base = out[j];
          break;
        }
      }
      if (base ? m.n !== base.n + 1 : m.n !== 1) continue;
    }
    out.push(m);
  }
  // 单标记一律不切：一个 ` - ` / `1. ` 无法与正文里的连字符 / 编号区分
  // （`区间 10 - 20`、`第 1. 章`），而压平列表天然有 ≥2 项。
  if (out.length < 2) return [];
  return olChainsValid(out) ? out : [];
}

// 把 `## 标题 正文` / `标题 正文` / `标题（括注） 正文` / `标题：正文` 切成标题 + 正文。
// 只认白名单标题词：正文首词（`用户主要做…`）不在白名单，因此不会被误升标题。
function splitFlatHeading(
  text: string
): { prefix: string; heading: string; rest: string } | null {
  const hashed = PSEUDO_HEADING_RE.exec(text); // 含 "\n" 的文本已被 deflattenBlockText 挡掉
  const prefix = hashed ? `${hashed[1]} ` : "## ";
  const body = hashed ? hashed[2] : text;

  // 形态：标题词 + 括注 + 可选正文（`技术提示（供设计参考） - …`、`## 复现步骤（bug）`）
  const paren = /^([^\s：:（(]{2,12})([（(][^）)]{0,20}[）)])(?:\s+([\s\S]*))?$/.exec(
    body
  );
  if (paren && DEFLATTEN_HEADING_WORDS.has(paren[1])) {
    return {
      prefix,
      heading: paren[1] + paren[2],
      rest: (paren[3] ?? "").trim(),
    };
  }

  // 形态：标题词 + 空白 + 正文
  const spaced = /^([^\s：:（(]{2,12})\s+(\S[\s\S]*)$/.exec(body);
  if (spaced && DEFLATTEN_HEADING_WORDS.has(spaced[1])) {
    return { prefix, heading: spaced[1], rest: spaced[2].trim() };
  }

  // 形态：标题词 + 冒号 + 短值。值里出现句末标点说明是正文（`注意：不要在生产环境执行。`），
  // 只有「键：短值」才升标题。
  const colon = /^([^\s：:（(]{2,12})[：:]\s*(\S[\s\S]*)$/.exec(body);
  if (!colon || !DEFLATTEN_HEADING_WORDS.has(colon[1])) return null;
  if (/[。；！？]/.test(colon[2])) return null;
  return { prefix, heading: colon[1], rest: colon[2].trim() };
}

/**
 * 把历史压平块还原成「标题 + 段落 + 列表」的 Markdown 源文本。
 * 返回 null 表示不改动（干净数据、无法识别、或纯正文）。
 *
 * 拼接规则（`breaks:true` 下唯一正确的组合）：
 * - 标题 / 段落 / 列表之间用空行：不空行时 marked 的 lazy continuation 会把
 *   `- a` 吞进上一段，且 `breaks:true` 会把单换行渲染成 `<br>`；
 * - 列表项之间用单换行：空行会让 marked 产出 loose list（`<li><p>a</p></li>`），
 *   与干净数据的 tight list 结构不一致。
 */
export function deflattenBlockText(text: string): string | null {
  if (text.includes("\n")) return null; // 干净数据 / 已还原数据：不动，同时保证幂等

  let prefix = "";
  let heading = "";
  let body = text;
  const h = splitFlatHeading(text);
  if (h) {
    prefix = h.prefix;
    heading = h.heading;
    body = h.rest;
  }

  const markers = acceptFlatMarkers(body, scanFlatMarkers(body));
  if (markers.length === 0) {
    if (!heading) return null; // 纯正文块：一个字都不改
    if (!body.trim()) return `${prefix}${heading}`;
    return `${prefix}${heading}\n\n${body.trim()}`;
  }

  const parts: string[] = [];
  if (heading) parts.push(`${prefix}${heading}`);
  const lead = body.slice(0, markers[0].at).trim();
  if (lead) parts.push(lead);

  const lines = markers.map((m, idx) => {
    const nextAt = idx + 1 < markers.length ? markers[idx + 1].at : body.length;
    const content = body.slice(m.textStart, nextAt).trim();
    const indent = " ".repeat(m.indent);
    if (m.kind === "task") return `${indent}${body.slice(m.at, m.at + 6)}${content}`;
    if (m.kind === "ul") return `${indent}- ${content}`;
    return `${indent}${m.n}. ${content}`;
  });
  parts.push(lines.join("\n"));
  return parts.join("\n\n");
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
      // 历史压平块两步走：先按启发式注入换行还原标题/列表，再交给既有的伪标题降级。
      // 干净数据（块内含 linebreak）在 deflattenBlockText 首行就返回 null，走原逻辑。
      const deflated = deflattenBlockText(text);
      const basis = deflated === null ? text : deflated;
      const demoted = demotePseudoHeading(basis);
      return demoted === null ? basis : demoted;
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
