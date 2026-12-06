import { SESSION_COOKIE, cookie, endSession } from "@/lib/auth";

export async function POST(req: Request) {
  await endSession(req);
  return Response.json({ ok: true }, { headers: { "Set-Cookie": cookie(req, SESSION_COOKIE, "", 0) } });
}
