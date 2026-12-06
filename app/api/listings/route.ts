import { repoSlug } from "@/lib/import/analyze";
import { addUserGuide, authEnabled, canPush, getSession } from "@/lib/auth";
import { fetchLiveRepo, withGitHubToken } from "@/lib/import/github";
import { startImport } from "@/lib/import/run";
import { checkListing, type DirectoryEntry, type Listing } from "@/lib/listings";
import { getStore } from "@/lib/store";

// Simple abuse guard: 5 submissions per hour per client address.
const g = globalThis as unknown as { __guidehubSubmits?: Map<string, number[]> };
const submits: Map<string, number[]> = (g.__guidehubSubmits ??= new Map<string, number[]>());

function limited(req: Request): boolean {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || req.headers.get("x-real-ip") || "local";
  const now = Date.now();
  const recent = (submits.get(ip) ?? []).filter((t) => now - t < 3_600_000);
  if (recent.length >= 5) return true;
  submits.set(ip, [...recent, now]);
  return false;
}

/** The public directory: listings with their guide summary (or import status). */
export async function GET() {
  const store = getStore();
  const [listings, repos] = await Promise.all([store.listListings(), store.listRepos()]);
  const bySlug = new Map(repos.map((r) => [r.slug, r]));
  const entries: DirectoryEntry[] = [];
  for (const l of listings) {
    const guide = bySlug.get(l.slug);
    if (guide) {
      entries.push({ ...l, guide, status: "listed" });
      continue;
    }
    const job = l.jobId ? await store.getJob(l.jobId) : null;
    if (job?.status === "failed") entries.push({ ...l, status: "failed", error: job.error });
    else if (job) entries.push({ ...l, status: "importing" });
    // No guide and no job (e.g. server restarted mid-import): hide until re-submitted.
  }
  // Live numbers for listed repos (GitHub ETags make repeat polls free); never blocks for long.
  const signal = AbortSignal.timeout(4000);
  await Promise.allSettled(
    entries
      .filter((e) => e.status === "listed")
      .slice(0, 30)
      .map(async (e) => {
        const r = await fetchLiveRepo(e.owner, e.name, signal);
        e.live = { stars: r.stars, forks: r.forks, openIssues: r.openIssues, pushedAt: r.pushedAt };
      }),
  );
  return Response.json({ listings: entries }, { headers: { "Cache-Control": "no-store" } });
}

/** Add (or update) a listing and build its guide. */
export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Send JSON: { url, helpWith, tags, maintainer }" }, { status: 400 });
  }
  // With GitHub sign-in configured, only people with push access can list a repo, and it shows as verified.
  const session = await getSession(req);
  if (authEnabled() && !session) return Response.json({ error: "Sign in with GitHub to list a repo you maintain." }, { status: 401 });
  const c = checkListing(body as never, session?.user.login);
  if (!c.ok) return Response.json({ error: c.error }, { status: 400 });
  if (limited(req)) return Response.json({ error: "Too many submissions from here. Try again in an hour." }, { status: 429 });
  if (session && !(await canPush(session.token, c.owner, c.name)))
    return Response.json({ error: `@${session.user.login} doesn't have push access to ${c.owner}/${c.name}. Only maintainers can list a repo.` }, { status: 403 });

  const { job, error, status } = await withGitHubToken(session?.token, () =>
    startImport(`https://github.com/${c.owner}/${c.name}`, { onDone: session ? (slug) => addUserGuide(session.user.login, slug) : undefined }),
  );
  if (!job) return Response.json({ error }, { status });
  const listing: Listing = {
    slug: repoSlug(c.owner, c.name),
    owner: c.owner,
    name: c.name,
    helpWith: c.helpWith,
    tags: c.tags,
    maintainer: c.maintainer,
    verified: !!session,
    addedAt: new Date().toISOString(),
    jobId: job.id,
  };
  await getStore().saveListing(listing);
  return Response.json({ listing, job }, { status: 201 });
}
