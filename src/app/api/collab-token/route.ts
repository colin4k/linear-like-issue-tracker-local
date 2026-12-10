import { NextRequest, NextResponse } from "next/server";
import { SignJWT } from "jose";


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
    // The browser connects to the same collaboration server the app uses,
    // so operators only configure COLLAB_URL once, on the server.
    url: process.env.COLLAB_URL || "ws://localhost:1234",
  });
}
