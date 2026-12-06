import { randomBytes } from "node:crypto";
import { STATE_COOKIE, authEnabled, authorizeUrl, cookie, safeNext } from "@/lib/auth";

/** Start "Sign in with GitHub": remember a random state (and where to go back), then send the user to GitHub. */
export async function GET(req: Request) {
  if (!authEnabled()) return Response.json({ error: "GitHub sign-in is not configured on this server." }, { status: 404 });
  const next = safeNext(new URL(req.url).searchParams.get("next"));
  const state = randomBytes(24).toString("base64url");
  return new Response(null, {
    status: 302,
    headers: { Location: authorizeUrl(req, state), "Set-Cookie": cookie(req, STATE_COOKIE, `${state}|${next}`, 600) },
  });
}
