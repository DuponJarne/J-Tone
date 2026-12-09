import crypto from "crypto";
import { cookies } from "next/headers";

export const AUTH_COOKIE_NAME = "jtone_auth";
const TOKEN_PAYLOAD = "jtone-authorized-v1";

export function getAccessCode(): string {
  return (process.env.APP_ACCESS_CODE || "").trim();
}

export function isAuthEnabled(): boolean {
  return getAccessCode().length > 0;
}

export function createAuthToken(): string {
  const secret = getAccessCode();
  return crypto
    .createHmac("sha256", secret)
    .update(TOKEN_PAYLOAD)
    .digest("hex");
}

export function verifyAccessCode(input: string): boolean {
  const expected = getAccessCode();
  if (!expected) return true;

  const a = Buffer.from(input.trim(), "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function isRequestAuthenticated(): Promise<boolean> {
  if (!isAuthEnabled()) return true;

  const cookieStore = await cookies();
  const token = cookieStore.get(AUTH_COOKIE_NAME)?.value;
  if (!token) return false;

  const expected = createAuthToken();
  const a = Buffer.from(token, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
