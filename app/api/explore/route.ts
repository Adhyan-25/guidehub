import { mapSearch, queryFromParams, searchPath, webSearchUrl } from "@/lib/explore";
import { getSession } from "@/lib/auth";
import { getLive, ImportError, withGitHubToken } from "@/lib/import/github";
import { limited, tooMany } from "@/lib/ratelimit";

/**
 * Live search of public GitHub: repos with good-first / help-wanted issues, or the issues themselves.
 * Answers are cached by URL with their ETag (lib/import/github.ts getLive), so repeat searches are cheap.
 * GitHub allows 10 searches/minute without GITHUB_TOKEN, 30 with it.
 */
export async function GET(req: Request) {
  if (limited(req, "explore", 30, 60_000)) return tooMany("searches");
  const x = queryFromParams(new URL(req.url).searchParams);
  try {
    const session = await getSession(req);
    const raw = await withGitHubToken(session?.token, () => getLive<{ total_count?: number; items?: unknown[] }>(searchPath(x), AbortSignal.timeout(10_000)));
    return Response.json(mapSearch(x, raw), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    const error = e instanceof ImportError ? e.message : "GitHub search could not be reached.";
    return Response.json({ error, webUrl: webSearchUrl(x) }, { status: 502 });
  }
}
