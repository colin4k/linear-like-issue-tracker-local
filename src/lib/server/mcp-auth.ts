import { NextRequest, NextResponse } from "next/server";

/**
 * Bearer-token guard for the MCP bridge endpoints. The MCP server is the only
 * intended caller; when MCP_API_TOKEN is unset the endpoints are disabled
 * rather than silently open.
 */
export function assertMcpToken(request: NextRequest): NextResponse | null {
  const expected = process.env.MCP_API_TOKEN;
  if (!expected) {
    return NextResponse.json(
      { error: "MCP API is disabled: MCP_API_TOKEN is not configured" },
      { status: 503 }
    );
  }

  const header = request.headers.get("authorization") ?? "";
  const token = header.replace(/^Bearer\s+/i, "").trim();
  if (!token || token !== expected) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return null;
}
