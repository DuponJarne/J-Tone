import { NextResponse } from "next/server";
import {
  AUTH_COOKIE_NAME,
  createAuthToken,
  isAuthEnabled,
  isRequestAuthenticated,
  verifyAccessCode,
} from "@/lib/auth";

export async function GET() {
  const enabled = isAuthEnabled();
  const authenticated = await isRequestAuthenticated();
  return NextResponse.json({ protected: enabled, authenticated });
}

export async function POST(request: Request) {
  if (!isAuthEnabled()) {
    return NextResponse.json({ authenticated: true });
  }

  try {
    const body = (await request.json()) as { code?: string };
    const code = String(body.code || "");

    if (!verifyAccessCode(code)) {
      return NextResponse.json(
        { error: "Incorrect access code. Please try again." },
        { status: 401 }
      );
    }

    const response = NextResponse.json({ authenticated: true });
    response.cookies.set(AUTH_COOKIE_NAME, createAuthToken(), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 30, // 30 dagen ingelogd blijven
    });
    return response;
  } catch {
    return NextResponse.json({ error: "Ongeldig verzoek." }, { status: 400 });
  }
}

export async function DELETE() {
  const response = NextResponse.json({ authenticated: false });
  response.cookies.set(AUTH_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return response;
}
