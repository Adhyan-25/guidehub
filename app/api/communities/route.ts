import { communityById, communitySearchPath, communityWebUrl, mapCommunity } from "@/lib/communities";
import { getSession } from "@/lib/auth";
import { getLive, ImportError, withGitHubToken } from "@/lib/import/github";
import { limited, tooMany } from "@/lib/ratelimit";

/** New public repos opened by one open source community (?id=cncf), from GitHub search; cached by ETag. */
export async function GET(req: Request) {
  if (limited(req, "explore", 30, 60_000)) return tooMany("searches");
  const c = communityById(new URL(req.url).searchParams.get("id"));
  if (!c) return Response.json({ error: "Unknown community." }, { status: 404 });
  try {
    const session = await getSession(req);
    const raw = await withGitHubToken(session?.token, () => getLive<{ total_count?: number; items?: unknown[] }>(communitySearchPath(c), AbortSignal.timeout(10_000)));
    return Response.json(mapCommunity(c, raw), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    const error = e instanceof ImportError ? e.message : "GitHub search could not be reached.";
    return Response.json({ error, webUrl: communityWebUrl(c) }, { status: 502 });
  }
}
