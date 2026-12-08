import { guideOwner, userGuides } from "@/lib/auth";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

/** The guides this person imported, newest first. Guide data is shared; each person's list is their own. */
export async function GET(req: Request) {
  const { key } = await guideOwner(req);
  if (!key) return Response.json({ repos: [] }, { headers: { "Cache-Control": "no-store" } });
  const [slugs, all] = await Promise.all([userGuides(key), getStore().listRepos()]);
  const by = new Map(all.map((r) => [r.slug, r]));
  return Response.json({ repos: slugs.map((s) => by.get(s)).filter(Boolean) }, { headers: { "Cache-Control": "no-store" } });
}
