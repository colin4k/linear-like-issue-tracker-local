import { NextRequest, NextResponse } from "next/server";
import { SignJWT } from "jose";


/**
 * The browser must reach the collaboration server over the same host it used
 * for the page: hard-coding a LAN IP breaks every other entry point (domain,
 * tunnel, second NIC). COLLAB_PUBLIC_URL wins when the socket lives somewhere
 * else, e.g. behind a reverse proxy that only forwards 3100.
 */
function resolveCollabUrl(request: NextRequest): string {
  const explicit = process.env.COLLAB_PUBLIC_URL?.trim();
  if (explicit) return explicit;

  const hostHeader = request.headers.get("host") ?? "";
  const host = hostHeader.split(":")[0];
  if (host) {
    const forwarded = request.headers.get("x-forwarded-proto");
    const secure =
      forwarded === "https" ||
      request.nextUrl.protocol.replace(":", "") === "https";
    const port = process.env.COLLAB_PORT?.trim() || "1234";
    return `${secure ? "wss" : "ws"}://${host}:${port}`;
  }

  return process.env.COLLAB_URL || "ws://localhost:1234";
}

export async function POST(request: NextRequest) {
  const secret = process.env.COLLAB_JWT_SECRET;
  if (!secret) {
    return NextResponse.json(
      { error: "COLLAB_JWT_SECRET is not configured" },
      { status: 500 }
    );
  }

  let body: {
    userId?: string;
    name?: string;
    color?: string;
    room?: string;
  };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const userId = body.userId?.trim();
  if (!userId || !/^[A-Za-z0-9_-]{1,64}$/.test(userId)) {
    return NextResponse.json({ error: "Invalid userId" }, { status: 400 });
  }

  const token = await new SignJWT({
    name: body.name ?? userId,
    color: body.color ?? "#999999",
    room: body.room ?? "",
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime("12h")
    .sign(new TextEncoder().encode(secret));

  return NextResponse.json({
    token,
    url: resolveCollabUrl(request),
  });
}
