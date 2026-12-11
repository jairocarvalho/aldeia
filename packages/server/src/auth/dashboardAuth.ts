import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { FastifyRequest } from "fastify";

export const SESSION_COOKIE_NAME = "aldeia_session";
const SESSION_MAX_AGE_SEC = 7 * 24 * 60 * 60;
const SIGNING_SALT = "aldeia-dashboard-auth-v1";

function base64url(buf: Buffer): string {
  return buf
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function base64urlDecode(s: string): Buffer | null {
  try {
    const pad = (4 - (s.length % 4)) % 4;
    const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat(pad);
    return Buffer.from(b64, "base64");
  } catch {
    return null;
  }
}

export function getDashboardPassword(): string {
  return process.env.DASHBOARD_PASSWORD?.trim() ?? "";
}

export function isDashboardPasswordConfigured(): boolean {
  return getDashboardPassword().length > 0;
}

export function assertDashboardPasswordConfigured(): void {
  if (!isDashboardPasswordConfigured()) {
    console.error(
      "DASHBOARD_PASSWORD não definida — login e API da dashboard bloqueados até configurar (.env ou variável de ambiente).",
    );
  }
}

export function currentPasswordEpoch(): string {
  return createHash("sha256")
    .update(getDashboardPassword(), "utf8")
    .digest("hex")
    .slice(0, 16);
}

function signingKey(): Buffer {
  const extra = process.env.AUTH_SIGNING_SECRET?.trim() ?? "";
  return createHash("sha256")
    .update(`${SIGNING_SALT}:${extra}:${getDashboardPassword()}`, "utf8")
    .digest();
}

function signPayload(payload: string): string {
  return base64url(createHmac("sha256", signingKey()).update(payload).digest());
}

function sha256Equal(a: string, b: string): boolean {
  const da = createHash("sha256").update(a, "utf8").digest();
  const db = createHash("sha256").update(b, "utf8").digest();
  return timingSafeEqual(da, db);
}

export function verifyPassword(plain: string): boolean {
  const expected = getDashboardPassword();
  if (!expected) return false;
  return sha256Equal(plain, expected);
}

export function createSessionToken(): string | null {
  if (!isDashboardPasswordConfigured()) return null;
  const epoch = currentPasswordEpoch();
  const exp = Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SEC;
  const payload = `${epoch}.${exp}`;
  const sig = signPayload(payload);
  return `${base64url(Buffer.from(payload, "utf8"))}.${sig}`;
}

export function parseSessionToken(token: string): boolean {
  if (!isDashboardPasswordConfigured()) return false;
  const dot = token.lastIndexOf(".");
  if (dot <= 0) return false;
  const payloadBuf = base64urlDecode(token.slice(0, dot));
  if (!payloadBuf) return false;
  const payload = payloadBuf.toString("utf8");
  const sig = token.slice(dot + 1);
  if (signPayload(payload) !== sig) return false;
  const [epoch, expStr] = payload.split(".");
  if (!epoch || !expStr) return false;
  if (epoch !== currentPasswordEpoch()) return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) {
    return false;
  }
  return true;
}

function readCookie(req: FastifyRequest, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const trimmed = part.trim();
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    if (trimmed.slice(0, eq) === name) {
      return decodeURIComponent(trimmed.slice(eq + 1));
    }
  }
  return undefined;
}

export function verifyRequestSession(req: FastifyRequest): boolean {
  const token = readCookie(req, SESSION_COOKIE_NAME);
  if (!token) return false;
  return parseSessionToken(token);
}

export function buildSessionSetCookieHeader(token: string): string {
  const secure =
    process.env.COOKIE_SECURE === "1" ||
    process.env.COOKIE_SECURE === "true";
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    "HttpOnly",
    "Path=/",
    "SameSite=Lax",
    `Max-Age=${SESSION_MAX_AGE_SEC}`,
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

export function buildSessionClearCookieHeader(): string {
  const secure =
    process.env.COOKIE_SECURE === "1" ||
    process.env.COOKIE_SECURE === "true";
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    "HttpOnly",
    "Path=/",
    "SameSite=Lax",
    "Max-Age=0",
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

export function isPublicApiRoute(method: string, pathname: string): boolean {
  if (pathname === "/api/health" && method === "GET") return true;
  if (pathname === "/api/auth/login" && method === "POST") return true;
  if (pathname === "/api/auth/logout" && method === "POST") return true;
  if (pathname === "/api/auth/session" && method === "GET") return true;
  return false;
}