import { marked } from "marked";
import sanitizeHtml from "sanitize-html";

/**
 * 26 项沿用 Attachments.tsx:201-228 的既有白名单，
 * 另补 input（任务列表复选框）与 span（危险链接降级落点），共 28 项。
 * 不加 img：本期不做远程图片加载。
 */
const ALLOWED_TAGS = [
  "p", "br", "strong", "em", "s", "del", "code", "pre", "blockquote",
  "ul", "ol", "li",
  "h1", "h2", "h3", "h4", "h5", "h6",
  "a", "hr",
  "table", "thead", "tbody", "tr", "th", "td",
  "input", "span",
];

/**
 * target/rel 必须写进白名单：实测 sanitize-html 的 transformTags 先执行、
 * 属性过滤后执行，不列 target/rel 时链接会被剥成无 target 的 <a>。
 */
const ALLOWED_ATTRIBUTES = {
  a: ["href", "title", "target", "rel"],
  input: ["type", "checked", "disabled"],
  th: ["align"],
  td: ["align"],
  ol: ["start"],
};

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export type MarkdownOptions = { breaks?: boolean };

export function renderMarkdown(text: string, options: MarkdownOptions = {}): string {
  if (typeof text !== "string" || !text.trim()) return "";

  const breaks = options.breaks ?? true;

  try {
    // 必须 async:false，否则 marked.d.ts:612 的重载返回 string | Promise<string>，
    // 喂给 sanitizeHtml 时 tsc(strict) 直接报错。
    const html = marked.parse(text, { async: false, gfm: true, breaks });

    const clean = sanitizeHtml(html, {
      allowedTags: ALLOWED_TAGS,
      allowedAttributes: ALLOWED_ATTRIBUTES,
      allowedSchemes: ["http", "https", "mailto"],
      allowProtocolRelative: false, // 不写这条，//evil.com/a 会存活成可点外链
      transformTags: {
        a(tagName, attribs) {
          const href = attribs.href ?? "";
          // title 可选：直接 `attribs.title ? { title } : {}` 会得到 title?: undefined，
          // 展开后撞 Attributes（[attr: string]: string），tsc 报 TS2322。
          // 用 Record<string, string> 承载，空分支就是纯 {}。
          const extra: Record<string, string> = attribs.title
            ? { title: attribs.title }
            : {};

          if (/^(?:https?:|mailto:)/i.test(href)) {
            return {
              tagName,
              attribs: { href, ...extra, target: "_blank", rel: "noopener noreferrer" },
            };
          }
          // 站内相对路径与页内锚点：保留可点 <a>，不加 target/rel
          if (href.startsWith("#")) return { tagName, attribs: { href, ...extra } };
          if (href.startsWith("/") && !href.startsWith("//")) {
            return { tagName, attribs: { href, ...extra } };
          }
          // 危险 scheme / 协议相对 / 空 href：正文保留，链接降级为 span
          return { tagName: "span", attribs: {} };
        },
      },
    });

    // 纯图片段落被剥后只剩空 <p>；\s* 是必要的（不带就漏掉 <p></p>\n）
    return clean.replace(/<p>\s*<\/p>\s*/g, "").trim();
  } catch {
    return `<p>${escapeHtml(text)}</p>`;
  }
}
