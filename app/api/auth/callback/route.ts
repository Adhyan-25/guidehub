import { SESSION_COOKIE, claimVisitorGuides, STATE_COOKIE, appOrigin, authEnabled, cookie, createSession, exchangeCode, fetchUser, readCookie, safeEqual, safeNext } from "@/lib/auth";

/** GitHub sends the user back here with ?code&state. Check the state, swap the code for a token, start a session. */
export async function GET(req: Request) {
  if (!authEnabled()) return Response.json({ error: "GitHub sign-in is not configured on this server." }, { status: 404 });
  const u = new URL(req.url);
  const code = u.searchParams.get("code");
  const state = u.searchParams.get("state") ?? "";
  const [saved, nextRaw] = (readCookie(req, STATE_COOKIE) ?? "").split("|");
  const back = (path: string, extra: string[] = []) => {
    const h = new Headers({ Location: `${appOrigin(req)}${path}` });
    h.append("Set-Cookie", cookie(req, STATE_COOKIE, "", 0));
    for (const c of extra) h.append("Set-Cookie", c);
    return new Response(null, { status: 302, headers: h });
  };
  if (!code || !saved || !safeEqual(saved, state)) return back("/?signin=failed#home");
  try {
    const token = await exchangeCode(req, code);
    const user = await fetchUser(token);
    const s = await createSession(user, token);
    await claimVisitorGuides(req, user.login).catch(() => {});
    return back(safeNext(nextRaw ?? "/"), [cookie(req, SESSION_COOKIE, s.id, s.maxAge)]);
  } catch (e) {
    console.error("[auth]", e instanceof Error ? e.message : e);
    return back("/?signin=failed#home");
  }
}
