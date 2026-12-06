import { getSession, userGuides } from "@/lib/auth";
import { getStore } from "@/lib/store";

/** Guides the signed-in user built, newest first. */
export async function GET(req: Request) {
  const s = await getSession(req);
  if (!s) return Response.json({ error: "Sign in to see your guides." }, { status: 401 });
  const [slugs, all] = await Promise.all([userGuides(s.user.login), getStore().listRepos()]);
  const by = new Map(all.map((r) => [r.slug, r]));
  return Response.json({ repos: slugs.map((x) => by.get(x)).filter(Boolean) }, { headers: { "Cache-Control": "no-store" } });
}
