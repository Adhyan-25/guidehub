// GitHub sign-in (OAuth web flow) with server-side sessions.
// Turned on by GITHUB_CLIENT_ID + GITHUB_CLIENT_SECRET + SESSION_SECRET. Without them the app works signed-out.
//
// The browser only holds a random session id (httpOnly cookie). The GitHub token stays on the server,
// encrypted with AES-256-GCM under a key derived from SESSION_SECRET, and is used for that user's
// GitHub calls (their own 5,000/hour limit) and to check push access before a repo is listed.

import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { getStore } from "./store";

export interface SessionUser {
  id: number;
  login: string;
  name: string;
  avatarUrl: string;
}

interface StoredSession {
  user: SessionUser;
  token: string; // encrypted
  expiresAt: string;
}

export const SESSION_COOKIE = "gh_session";
export const STATE_COOKIE = "gh_oauth_state";
/** Random id for signed-out visitors, so their imported guides stay theirs. */
export const VISITOR_COOKIE = "gh_vid";
const SESSION_DAYS = 30;

export function authEnabled(): boolean {
  return !!(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET && (process.env.SESSION_SECRET ?? "").length >= 32);
}

const oauthBase = () => process.env.GITHUB_OAUTH_URL ?? "https://github.com";
const apiBase = () => process.env.GITHUB_API_URL ?? "https://api.github.com";

function key(): Buffer {
  return createHash("sha256").update(`guidehub-token:${process.env.SESSION_SECRET}`).digest();
}

export function seal(text: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), body].map((b) => b.toString("base64url")).join(".");
}

export function unseal(sealed: string): string | null {
  try {
    const [iv, tag, body] = sealed.split(".").map((p) => Buffer.from(p, "base64url"));
    const d = createDecipheriv("aes-256-gcm", key(), iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(body), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}

/** Sessions are stored under a hash of the cookie value, so a leaked store doesn't leak live cookies. */
const sessionKey = (id: string) => createHash("sha256").update(id).digest("hex");

export function readCookie(req: Request, name: string): string | null {
  const raw = req.headers.get("cookie") ?? "";
  for (const part of raw.split(/;\s*/)) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i) === name) return decodeURIComponent(part.slice(i + 1));
  }
  return null;
}

export function cookie(req: Request, name: string, value: string, maxAgeSec: number): string {
  const secure = new URL(req.url).protocol === "https:" || req.headers.get("x-forwarded-proto") === "https";
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${secure ? "; Secure" : ""}`;
}

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Only same-site relative paths, so the login redirect can't be turned into an open redirect. */
export function safeNext(next: string | null): string {
  return next && /^\/(?!\/)[\w\-./?#=&%]*$/.test(next) ? next : "/";
}

export function appOrigin(req: Request): string {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  const u = new URL(req.url);
  const proto = req.headers.get("x-forwarded-proto") ?? u.protocol.replace(":", "");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? u.host;
  return `${proto}://${host}`;
}

export function authorizeUrl(req: Request, state: string): string {
  const p = new URLSearchParams({
    client_id: process.env.GITHUB_CLIENT_ID ?? "",
    redirect_uri: `${appOrigin(req)}/api/auth/callback`,
    state,
    allow_signup: "true",
  });
  // No scopes: public profile only. Push access to public repos is still visible through `permissions`.
  return `${oauthBase()}/login/oauth/authorize?${p}`;
}

export async function exchangeCode(req: Request, code: string): Promise<string> {
  const r = await fetch(`${oauthBase()}/login/oauth/access_token`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json", "User-Agent": "guidehub" },
    body: JSON.stringify({
      client_id: process.env.GITHUB_CLIENT_ID,
      client_secret: process.env.GITHUB_CLIENT_SECRET,
      code,
      redirect_uri: `${appOrigin(req)}/api/auth/callback`,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  const b = (await r.json().catch(() => ({}))) as { access_token?: string; error_description?: string };
  if (!b.access_token) throw new Error(b.error_description ?? "GitHub did not return a token.");
  return b.access_token;
}

export async function fetchUser(token: string): Promise<SessionUser> {
  const r = await fetch(`${apiBase()}/user`, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "User-Agent": "guidehub" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) throw new Error(`GitHub answered ${r.status} for the user profile.`);
  const u = (await r.json()) as { id: number; login: string; name?: string | null; avatar_url?: string };
  return { id: u.id, login: u.login, name: u.name ?? u.login, avatarUrl: u.avatar_url ?? `https://github.com/${u.login}.png` };
}

export async function createSession(user: SessionUser, token: string): Promise<{ id: string; maxAge: number }> {
  const id = randomBytes(32).toString("base64url");
  const maxAge = SESSION_DAYS * 86_400;
  await getStore().kvSet<StoredSession>("sessions", sessionKey(id), {
    user,
    token: seal(token),
    expiresAt: new Date(Date.now() + maxAge * 1000).toISOString(),
  });
  return { id, maxAge };
}

export async function getSession(req: Request): Promise<{ user: SessionUser; token: string } | null> {
  if (!authEnabled()) return null;
  const id = readCookie(req, SESSION_COOKIE);
  if (!id || id.length > 100) return null;
  const s = await getStore().kvGet<StoredSession>("sessions", sessionKey(id));
  if (!s) return null;
  if (Date.parse(s.expiresAt) < Date.now()) {
    await getStore().kvSet("sessions", sessionKey(id), null);
    return null;
  }
  const token = unseal(s.token);
  return token ? { user: s.user, token } : null;
}

export async function endSession(req: Request): Promise<void> {
  const id = readCookie(req, SESSION_COOKIE);
  if (id) await getStore().kvSet("sessions", sessionKey(id), null);
}

/** Does this user have push (or admin/maintain) access to the repo? Uses their own token. */
export async function canPush(token: string, owner: string, name: string): Promise<boolean> {
  const r = await fetch(`${apiBase()}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "User-Agent": "guidehub" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) return false;
  const b = (await r.json()) as { permissions?: { admin?: boolean; maintain?: boolean; push?: boolean } };
  return !!(b.permissions?.admin || b.permissions?.maintain || b.permissions?.push);
}

/** Remember which guides a user built, for "My guides". */
export async function addUserGuide(login: string, slug: string): Promise<void> {
  const store = getStore();
  const list = (await store.kvGet<string[]>("user-guides", login)) ?? [];
  await store.kvSet("user-guides", login, [slug, ...list.filter((s) => s !== slug)].slice(0, 200));
}

export async function userGuides(login: string): Promise<string[]> {
  return (await getStore().kvGet<string[]>("user-guides", login)) ?? [];
}

/**
 * Whose guide list a request reads and writes: the GitHub login when signed in, else "anon:<visitor id>"
 * (GitHub logins never contain ":"). `setCookie` is set when a new visitor id was just made.
 */
export async function guideOwner(req: Request, create = false): Promise<{ key: string | null; setCookie?: string }> {
  const s = await getSession(req);
  if (s) return { key: s.user.login };
  const vid = readCookie(req, VISITOR_COOKIE);
  if (vid && /^[a-f0-9]{32}$/.test(vid)) return { key: `anon:${vid}` };
  if (!create) return { key: null };
  const id = randomBytes(16).toString("hex");
  return { key: `anon:${id}`, setCookie: cookie(req, VISITOR_COOKIE, id, 60 * 60 * 24 * 365) };
}

/** On sign-in, move the guides this browser built while signed out into the account. */
export async function claimVisitorGuides(req: Request, login: string): Promise<void> {
  const vid = readCookie(req, VISITOR_COOKIE);
  if (!vid || !/^[a-f0-9]{32}$/.test(vid)) return;
  const store = getStore();
  const mine = await userGuides(`anon:${vid}`);
  if (!mine.length) return;
  const list = await userGuides(login);
  await store.kvSet("user-guides", login, [...mine, ...list.filter((x) => !mine.includes(x))].slice(0, 200));
  await store.kvSet("user-guides", `anon:${vid}`, null);
}
