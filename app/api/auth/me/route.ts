import { authEnabled, getSession } from "@/lib/auth";

/** Who is signed in (never the token). `enabled` tells the UI whether to show "Sign in with GitHub". */
export async function GET(req: Request) {
  const s = await getSession(req);
  return Response.json({ enabled: authEnabled(), user: s?.user ?? null }, { headers: { "Cache-Control": "no-store" } });
}
