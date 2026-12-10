/** Shared validation helpers for the MCP bridge routes. */

export const MAX_TITLE = 500;
export const MAX_DESCRIPTION = 100_000;
export const MAX_COMMENT = 20_000;

/**
 * Normalises a link list, rejecting anything that is not an absolute
 * http(s) URL. Returns null when the input is invalid so callers can answer
 * 400 instead of silently storing a `javascript:` payload.
 */
export function sanitizeLinks(input: unknown): string[] | null {
  if (input === undefined || input === null) return [];
  if (!Array.isArray(input)) return null;

  const out: string[] = [];
  for (const raw of input) {
    if (typeof raw !== "string") return null;
    const value = raw.trim();
    if (!value) continue;

    let url: URL;
    try {
      url = new URL(value);
    } catch {
      return null;
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    out.push(url.toString());
  }
  return Array.from(new Set(out));
}
