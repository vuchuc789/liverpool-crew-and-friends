import { NextResponse } from "next/server";
import {
  ADMIN_COOKIE_NAME,
  ADMIN_SESSION_MAX_AGE_SECONDS,
  createAdminSessionToken,
  verifyAdminSecret,
} from "@/lib/auth";

export async function POST(request: Request) {
  let secret: string | null = null;
  try {
    const body: unknown = await request.json();
    if (body && typeof body === "object" && "secret" in body) {
      const value = (body as { secret?: unknown }).secret;
      if (typeof value === "string") secret = value;
    }
  } catch {
    secret = null;
  }

  const adminSecret = process.env.ADMIN_SECRET;
  if (!verifyAdminSecret(secret, adminSecret) || !adminSecret) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.set(ADMIN_COOKIE_NAME, createAdminSessionToken(adminSecret), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: ADMIN_SESSION_MAX_AGE_SECONDS,
  });
  return response;
}
