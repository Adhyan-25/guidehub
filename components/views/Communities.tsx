"use client";

import { useEffect, useState } from "react";
import { COMMUNITIES, NEW_REPO_DAYS, communitySearchPath, communityWebUrl, mapCommunity, type Community, type CommunityResult } from "@/lib/communities";
import { STATIC_PREVIEW } from "../state";
import { Icon, SectionTitle } from "../ui";
import { RepoCard } from "./Explore";

type Load = { status: "loading" } | { status: "ok"; data: CommunityResult } | { status: "error"; message: string };

/** Server route when there is one; in the static preview, GitHub straight from the browser, then a dated snapshot. */
async function load(c: Community, signal: AbortSignal): Promise<CommunityResult> {
  if (!STATIC_PREVIEW) {
    const b = (await (await fetch(`/api/communities?id=${c.id}`, { signal, cache: "no-store" })).json()) as CommunityResult & { error?: string };
    if (b.error) throw new Error(b.error);
    return b;
  }
  try {
    const r = await fetch(`https://api.github.com${communitySearchPath(c)}`, { signal, headers: { Accept: "application/vnd.github+json" } });
    if (r.ok) return mapCommunity(c, await r.json());
  } catch (e) {
    if (signal.aborted) throw e;
  }
  const r = await fetch("./guides/communities-snapshot.json");
  if (!r.ok) throw new Error("This hosted preview can't reach GitHub. Open the same search on github.com.");
  const snap = (await r.json()) as { fetchedAt: string; communities: Record<string, { total_count: number; items: unknown[] }> };
  const raw = snap.communities[c.id];
  if (!raw) throw new Error("No saved results for this community.");
  return { ...mapCommunity(c, raw, new Date(snap.fetchedAt)), snapshotAt: snap.fetchedAt };
}

/** The "Communities" page: its own sidebar section, independent of the open guide. */
export function CommunitiesView() {
  return (
    <div>
      <header className="retro relative overflow-hidden !bg-mint/40 p-6 sm:p-8">
        <h1 className="font-display max-w-[20ch] text-[clamp(2rem,4.4vw,3.4rem)] leading-[1.02]">Communities</h1>
        <p className="mt-3 max-w-[58ch] text-[16px]">Open source communities starting new projects, and Google Summer of Code organisations to contribute to.</p>
      </header>
      <Communities />
    </div>
  );
}

export function Communities() {
  const [c, setC] = useState(COMMUNITIES[0]);
  const [state, setState] = useState<Load>({ status: "loading" });

  useEffect(() => {
    const ctl = new AbortController();
    setState({ status: "loading" });
    load(c, ctl.signal)
      .then((data) => setState({ status: "ok", data }))
      .catch((e: Error) => !ctl.signal.aborted && setState({ status: "error", message: e.message || "GitHub could not be reached." }));
    return () => ctl.abort();
  }, [c]);

  return (
    <section className="mt-7">
      <SectionTitle
        action={
          state.status === "ok" && state.data.snapshotAt ? (
            <span className="tag bg-sun-soft">Snapshot from {new Date(state.data.snapshotAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</span>
          ) : undefined
        }
      >
        Communities opening new projects
      </SectionTitle>
      <p className="max-w-[66ch] text-[15px]">
        Open source communities that published new public repos in the last {NEW_REPO_DAYS} days, plus active Google Summer of Code projects. New projects
        are a good way in: the code is small, and the maintainers are still deciding how things work.
      </p>
      <div className="mt-3 flex flex-wrap gap-2" role="tablist" aria-label="Community">
        {COMMUNITIES.map((x) => (
          <button key={x.id} role="tab" aria-selected={x.id === c.id} onClick={() => setC(x)} className={`retro-sm lift px-3.5 py-1.5 text-sm font-medium ${x.id === c.id ? "!bg-sun" : ""}`}>
            {x.name}
          </button>
        ))}
      </div>
      <div className="retro mt-4 flex flex-wrap items-center gap-3 !bg-lilac/40 p-4">
        <div className="min-w-0 flex-1">
          <p className="font-display text-lg leading-tight">{c.name}</p>
          <p className="text-sm">{c.blurb}</p>
          <p className="mt-1 text-xs text-muted">{c.search ? `GitHub search: ${c.search}` : `GitHub orgs: ${c.orgs.join(", ")}`}</p>
          {c.more && (
            <a href={c.more.url} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-sm font-semibold underline-offset-4 hover:underline">
              {c.more.label} <Icon name="ext" size={14} />
            </a>
          )}
        </div>
        {state.status === "ok" && (
          <span className="text-center">
            <span className="font-display block text-3xl leading-none">{state.data.total}</span>
            <span className="text-xs">{c.search ? "active repos" : "new repos"}</span>
          </span>
        )}
      </div>
      {state.status === "loading" ? (
        <p className="retro mt-4 animate-pulse p-4 text-[15px]">Loading new repos…</p>
      ) : state.status === "error" ? (
        <div className="retro mt-4 flex flex-wrap items-center gap-3 p-4 text-[15px]">
          <p className="flex-1">Couldn&apos;t load new repos: {state.message}</p>
        </div>
      ) : !state.data.repos.length ? (
        <p className="retro mt-4 p-4 text-[15px]">No {c.search ? "active" : "new public"} repos from {c.name} in the last {NEW_REPO_DAYS} days.</p>
      ) : (
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {state.data.repos.map((r) => (
            <RepoCard key={r.url} r={r} createdAt={c.search ? undefined : r.createdAt} />
          ))}
        </div>
      )}
      <a href={communityWebUrl(c)} target="_blank" rel="noreferrer" className="btn btn-sun mt-4 inline-flex items-center gap-1.5">
        See all on GitHub <Icon name="ext" size={15} />
      </a>
    </section>
  );
}
