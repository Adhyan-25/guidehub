import { issuesSearchUrl, mapIssues } from "@/lib/contribute";
import { getSession } from "@/lib/auth";
import { fetchLiveRepo, fetchOpenIssues, ImportError, withGitHubToken } from "@/lib/import/github";
import { getStore } from "@/lib/store";

/**
 * Live GitHub data for a guide: stars, forks, open issues, latest commit, and newcomer issues
 * mapped to files. The page polls this every minute; GitHub ETags keep unchanged answers free.
 */
export async function GET(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  const repo = await getStore().getRepo(slug);
  if (!repo || repo.source !== "github") return Response.json({ error: "Guide not found." }, { status: 404 });
  const searchUrl = issuesSearchUrl(repo);
  const signal = AbortSignal.timeout(10_000);
  const session = await getSession(req);
  const [meta, issues] = await withGitHubToken(session?.token, () =>
    Promise.allSettled([fetchLiveRepo(repo.owner, repo.name, signal), fetchOpenIssues(repo.owner, repo.name, signal)]),
  );
  const why = (r: PromiseSettledResult<unknown>) =>
    r.status === "rejected" ? (r.reason instanceof ImportError ? r.reason.message : "GitHub could not be reached.") : undefined;
  const live = meta.status === "fulfilled" ? meta.value : null;
  return Response.json(
    {
      fetchedAt: new Date().toISOString(),
      repo: live,
      repoError: why(meta),
      /** True when the default branch has commits the guide hasn't analyzed. */
      behind: live ? live.headSha !== repo.commitSha : false,
      issues: issues.status === "fulfilled" ? mapIssues(repo, issues.value) : [],
      issuesError: why(issues),
      searchUrl,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
