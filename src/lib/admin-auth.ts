import crypto from "crypto";
import { cookies } from "next/headers";

export const ADMIN_COOKIE_NAME = "lnstore_admin_session";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 dias

export function getAdminPasswordConfig(): {
  password: string;
  isDefaultPassword: boolean;
} {
  const envPass = process.env.ADMIN_PASSWORD?.trim();
  if (envPass && envPass.length >= 4) {
    return { password: envPass, isDefaultPassword: false };
  }
  return { password: "lnstore123", isDefaultPassword: true };
}

function getSigningSecret(): string {
  return (
    process.env.ADMIN_SESSION_SECRET?.trim() ||
    `${getAdminPasswordConfig().password}:${process.env.CJ_API_KEY || "lnstore-local-secret"}`
  );
}

function signToken(payload: string): string {
  return crypto.createHmac("sha256", getSigningSecret()).update(payload).digest("hex");
}

export function createAdminSessionValue(): string {
  const exp = Date.now() + SESSION_MAX_AGE_SECONDS * 1000;
  const payload = `admin.${exp}`;
  const sig = signToken(payload);
  return `${payload}.${sig}`;
}

export function verifyAdminSessionValue(token: string | undefined): boolean {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;

  const [role, expStr, sig] = parts;
  if (role !== "admin") return false;

  const exp = Number(expStr);
  if (!Number.isFinite(exp) || Date.now() > exp) return false;

  const expected = signToken(`${role}.${expStr}`);
  try {
    const a = Buffer.from(sig, "hex");
    const b = Buffer.from(expected, "hex");
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export async function isAdminAuthenticated(): Promise<boolean> {
  const store = await cookies();
  const value = store.get(ADMIN_COOKIE_NAME)?.value;
  return verifyAdminSessionValue(value);
}

export function verifyPassword(candidate: string): boolean {
  const { password } = getAdminPasswordConfig();
  const a = Buffer.from(candidate);
  const b = Buffer.from(password);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export const ADMIN_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: SESSION_MAX_AGE_SECONDS,
};
