"use client";

import { useEffect, useRef, useState } from "react";
import { LANGUAGES, TOPICS, mapSearch, searchPath, searchSnapshot, toParams, type ExploreIssue, type ExploreQuery, type ExploreRepo, type ExploreResult, type ExploreSnapshot } from "@/lib/explore";
import { SaveIssueButton } from "../account";
import { ago, compact } from "../live";
import { Reveal } from "../reveal";
import { STATIC_PREVIEW, useGuide } from "../state";
import { Icon } from "../ui";
import { RetroSelect } from "../RetroSelect";

type Load = { status: "loading" } | { status: "ok"; data: ExploreResult } | { status: "error"; message: string; webUrl?: string };

/** Server route when there is one; in the static preview, GitHub's API straight from the browser (CORS allows it). */
export async function search(x: ExploreQuery, signal: AbortSignal): Promise<ExploreResult> {
  if (!STATIC_PREVIEW) {
    const r = await fetch(`/api/explore?${toParams(x)}`, { signal, cache: "no-store" });
    const b = (await r.json()) as ExploreResult & { error?: string };
    if (b.error) throw Object.assign(new Error(b.error), { webUrl: b.webUrl });
    return b;
  }
  let r: Response;
  try {
    r = await fetch(`https://api.github.com${searchPath(x)}`, { signal, headers: { Accept: "application/vnd.github+json" } });
  } catch (e) {
    if (signal.aborted) throw e;
    // The hosted preview is sandboxed and can't reach GitHub: show a dated copy of real search results instead.
    return fromSnapshot(x, signal);
  }
  if (!r.ok && (r.status === 403 || r.status === 429)) return fromSnapshot(x, signal);
  if (!r.ok) throw new Error(r.status === 403 || r.status === 429 ? "GitHub's search limit for this browser was reached. Wait a minute and try again." : `GitHub answered ${r.status}.`);
  return mapSearch(x, await r.json());
}

let snapshot: Promise<ExploreSnapshot> | null = null;
async function fromSnapshot(x: ExploreQuery, signal: AbortSignal): Promise<ExploreResult> {
  snapshot ??= fetch("./guides/explore-snapshot.json").then((r) => {
    if (!r.ok) throw new Error("This hosted preview can't reach GitHub. Run GuideHub locally or deployed for live results, or open the same search on github.com.");
    return r.json() as Promise<ExploreSnapshot>;
  });
  snapshot.catch(() => (snapshot = null));
  const snap = await snapshot;
  if (signal.aborted) throw new Error("aborted");
  return searchSnapshot(x, snap);
}

const SORTS: { id: NonNullable<ExploreQuery["sort"]>; label: string; modes: ExploreQuery["mode"][] }[] = [
  { id: "best", label: "Best match", modes: ["repos", "issues"] },
  { id: "stars", label: "Most stars", modes: ["repos"] },
  { id: "help", label: "Most help wanted", modes: ["repos"] },
  { id: "updated", label: "Recently updated", modes: ["repos", "issues"] },
];

export function ExploreView() {
  const [x, setX] = useState<ExploreQuery>({ mode: "repos", label: "good-first", minStars: 100, sort: "best" });
  const [text, setText] = useState("");
  const [load, setLoad] = useState<Load>({ status: "loading" });

  // Debounce typing; filters apply right away.
  useEffect(() => {
    const t = setTimeout(() => setX((v) => (v.q === text.trim() ? v : { ...v, q: text.trim() || undefined, page: 1 })), 450);
    return () => clearTimeout(t);
  }, [text]);

  useEffect(() => {
    const ctl = new AbortController();
    setLoad({ status: "loading" });
    search(x, ctl.signal)
      .then((data) => setLoad({ status: "ok", data }))
      .catch((e: Error & { webUrl?: string }) => {
        if (ctl.signal.aborted) return;
        setLoad({ status: "error", message: e.message || "GitHub could not be reached.", webUrl: e.webUrl });
      });
    return () => ctl.abort();
  }, [x]);

  const set = (patch: Partial<ExploreQuery>) => setX((v) => ({ ...v, ...patch, page: patch.page ?? 1 }));
  const pill = (on: boolean) => `rounded-full border-2 border-ink px-3 py-1 text-sm font-medium ${on ? "bg-sun shadow-[2px_2px_0_var(--color-ink)]" : "bg-card hover:bg-sun-soft"}`;

  return (
    <div>
      <header className="retro relative overflow-hidden !bg-sky/40 p-6 sm:p-8">
        <div aria-hidden className="float absolute -right-8 -top-10 hidden h-40 w-40 rounded-full border-[2.5px] border-ink bg-mint md:block" />
        <span className="tag bg-card">{STATIC_PREVIEW ? "Real GitHub data" : "Live from GitHub"}</span>
        <h1 className="font-display relative mt-3 max-w-[20ch] text-[clamp(2rem,4.4vw,3.4rem)] leading-[1.02]">Find a real project to contribute to</h1>
        <p className="relative mt-3 max-w-[58ch] text-[16px]">
          Search public GitHub for repositories with open &ldquo;good first issue&rdquo; or &ldquo;help wanted&rdquo; issues, or browse those issues directly. Build a guide
          for any result to see the code map and where to help.
        </p>
        <div className="relative mt-5 flex max-w-2xl gap-2">
          <label className="retro-sm flex h-12 min-w-0 flex-1 items-center gap-2 px-4">
            <Icon name="search" />
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={x.mode === "repos" ? "Search repos, e.g. markdown parser" : "Search issues, e.g. documentation typo"}
              className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted"
              aria-label="Search GitHub"
            />
          </label>
        </div>
      </header>

      <div className="mt-6 flex flex-wrap items-center gap-2" role="tablist" aria-label="What to browse">
        {(["repos", "issues"] as const).map((m) => (
          <button key={m} role="tab" aria-selected={x.mode === m} onClick={() => set({ mode: m, sort: "best" })} className={`retro-sm lift px-4 py-2 font-display ${x.mode === m ? "!bg-sun" : ""}`}>
            {m === "repos" ? "Repositories" : "Issues to pick up"}
          </button>
        ))}
        <span className="mx-1 hidden h-6 w-[2px] bg-ink/30 sm:block" />
        {(["good-first", "help-wanted"] as const).map((l) => (
          <button key={l} onClick={() => set({ label: l })} aria-pressed={x.label === l} className={pill(x.label === l)}>
            {l === "good-first" ? "Good first issue" : "Help wanted"}
          </button>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold">Language</span>
        <button onClick={() => set({ language: undefined })} aria-pressed={!x.language} className={pill(!x.language)}>
          Any
        </button>
        {LANGUAGES.map((l) => (
          <button key={l} onClick={() => set({ language: x.language === l ? undefined : l })} aria-pressed={x.language === l} className={pill(x.language === l)}>
            {l}
          </button>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold">Topic</span>
        {TOPICS.map((t) => (
          <button key={t} onClick={() => set({ topic: x.topic === t ? undefined : t })} aria-pressed={x.topic === t} className={pill(x.topic === t)}>
            #{t}
          </button>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
        <div className="flex items-center gap-2">
          <span className="font-semibold">Sort</span>
          <RetroSelect
            label="Sort"
            value={x.sort ?? "best"}
            options={SORTS.filter((s) => s.modes.includes(x.mode)).map((s) => ({ value: s.id, label: s.label }))}
            onChange={(sort) => set({ sort: sort as ExploreQuery["sort"] })}
            className="h-9 min-w-36"
          />
        </div>
        {x.mode === "repos" && (
          <div className="flex items-center gap-2">
            <span className="font-semibold">Min stars</span>
            <RetroSelect
              label="Min stars"
              value={x.minStars ?? 0}
              options={[0, 50, 100, 500, 1000, 5000].map((n) => ({ value: n, label: n ? `${compact(n)}+` : "Any" }))}
              onChange={(minStars) => set({ minStars: Number(minStars) })}
              className="h-9 min-w-24"
            />
          </div>
        )}
        {load.status === "ok" && load.data.snapshotAt && (
          <span className="tag bg-sun-soft !whitespace-normal" title="This hosted preview can't call GitHub, so it shows real GitHub search results saved on this date. Run GuideHub for live results.">
            Real GitHub data · snapshot from {new Date(load.data.snapshotAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
          </span>
        )}
        {load.status === "ok" && (
          <span className="ml-auto text-muted">
            {load.data.total.toLocaleString()} results ·{" "}
            <a href={load.data.webUrl} target="_blank" rel="noreferrer" className="font-semibold text-ink underline underline-offset-4">
              open on GitHub
            </a>
          </span>
        )}
      </div>

      <div className="mt-6">
        {load.status === "loading" ? (
          <div className="grid gap-5 md:grid-cols-2 2xl:grid-cols-3">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="retro h-44 animate-pulse !bg-cream" />
            ))}
          </div>
        ) : load.status === "error" ? (
          <div className="retro !bg-rose p-5">
            <p className="font-semibold">Couldn&apos;t search GitHub right now.</p>
            <p className="mt-1 text-sm">{load.message}</p>
            <a href={load.webUrl ?? `https://github.com/search?q=${encodeURIComponent('label:"good first issue" is:open')}&type=issues`} target="_blank" rel="noreferrer" className="btn mt-3 inline-flex">
              Search on github.com <Icon name="ext" size={15} />
            </a>
          </div>
        ) : x.mode === "repos" ? (
          load.data.repos.length ? (
            <div className="grid gap-5 md:grid-cols-2 2xl:grid-cols-3">
              {load.data.repos.map((r, i) => (
                <Reveal key={`${r.owner}/${r.name}`} delay={(i % 3) * 70}>
                  <RepoCard r={r} />
                </Reveal>
              ))}
            </div>
          ) : (
            <p className="retro p-5">No repositories match. Try fewer filters.</p>
          )
        ) : load.data.issues.length ? (
          <div className="space-y-3">
            {load.data.issues.map((i, n) => (
              <Reveal key={i.url} delay={(n % 4) * 50}>
                <IssueRow i={i} />
              </Reveal>
            ))}
          </div>
        ) : (
          <p className="retro p-5">No open, unassigned issues match. Try another language or label.</p>
        )}
      </div>

      {load.status === "ok" && (
        <div className="mt-6 flex items-center justify-center gap-3">
          <button className="btn !min-h-[40px]" disabled={(x.page ?? 1) <= 1} onClick={() => set({ page: (x.page ?? 1) - 1 })}>
            Previous
          </button>
          <span className="text-sm">Page {x.page ?? 1}</span>
          <button
            className="btn !min-h-[40px]"
            disabled={(x.page ?? 1) >= 10 || (x.mode === "repos" ? load.data.repos.length < 24 : load.data.issues.length < 30)}
            onClick={() => set({ page: (x.page ?? 1) + 1 })}
          >
            Next
          </button>
        </div>
      )}
      <p className="mt-4 text-center text-xs text-muted">
        Results come from GitHub search and can include repos you haven&apos;t built a guide for. GitHub allows about 10 searches a minute
        {STATIC_PREVIEW ? " from this browser." : " per server (30 with GITHUB_TOKEN)."}
      </p>
    </div>
  );
}

/** Build (or open) a guide for a GitHub repo, then jump to its Contribute view. */
function useGuideFor(owner: string, name: string) {
  const { imported, refreshImported, selectRepo } = useGuide();
  const slug = `${owner}--${name}`.toLowerCase();
  const have = imported.some((r) => r.slug === slug);
  const [state, setState] = useState<{ busy: boolean; note?: string; error?: boolean; progress?: number }>({ busy: false });
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const run = async () => {
    if (have) return void selectRepo(slug, "contribute");
    if (STATIC_PREVIEW) return setState({ busy: false, note: "This preview can't build new guides. Run GuideHub to do it.", error: true });
    setState({ busy: true, note: "Starting…", progress: 0.02 });
    try {
      const r = await fetch("/api/import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: `https://github.com/${owner}/${name}` }) });
      const b = (await r.json()) as { job?: { id: string }; error?: string };
      if (!b.job) throw new Error(b.error ?? "Import failed.");
      for (let i = 0; i < 300 && live.current; i++) {
        await new Promise((ok) => setTimeout(ok, 800));
        const j = ((await (await fetch(`/api/jobs/${b.job.id}`, { cache: "no-store" })).json()) as { job?: { status: string; message: string; error?: string; repoSlug?: string; progress?: number } }).job;
        if (!j) throw new Error("The import job was lost.");
        if (live.current) setState({ busy: true, note: j.message, progress: j.status === "done" ? 1 : (j.progress ?? 0) });
        if (j.status === "failed") throw new Error(j.error ?? "Import failed.");
        if (j.status === "done") {
          await refreshImported();
          await selectRepo(j.repoSlug ?? slug, "contribute");
          return;
        }
      }
    } catch (e) {
      if (live.current) setState({ busy: false, note: e instanceof Error ? e.message : "Import failed.", error: true });
    }
  };
  return { have, state, run };
}

function GuideButton({ owner, name }: { owner: string; name: string }) {
  const { have, state, run } = useGuideFor(owner, name);
  return (
    <div className="flex min-w-0 flex-col items-end">
      <button onClick={run} disabled={state.busy} className="btn btn-sun !min-h-[38px] !text-sm">
        {have ? "Open guide" : state.busy ? "Building…" : "Build guide"}
      </button>
      {state.busy && (
        <div
          role="progressbar"
          aria-label="Guide build progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round((state.progress ?? 0) * 100)}
          className="mt-1.5 h-2.5 w-full min-w-[120px] overflow-hidden rounded-full border-2 border-ink bg-card"
        >
          <div className="h-full bg-sun transition-[width] duration-500" style={{ width: `${Math.max(4, Math.round((state.progress ?? 0) * 100))}%` }} />
        </div>
      )}
      {state.note && <span className={`mt-1 max-w-[28ch] text-right text-xs ${state.error ? "text-ink" : "text-muted"}`}>{state.note}</span>}
    </div>
  );
}

export function RepoCard({ r, createdAt }: { r: ExploreRepo; createdAt?: string }) {
  return (
    <article className="retro flex h-full flex-col p-5">
      <div className="flex items-start gap-3">
        <img src={`https://github.com/${r.owner}.png?size=80`} alt="" width={44} height={44} className="h-11 w-11 shrink-0 rounded-full border-[2.5px] border-ink bg-cream" loading="lazy" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs text-muted">{r.owner}</p>
          <a href={r.url} target="_blank" rel="noreferrer" className="font-display block truncate text-xl leading-tight underline-offset-4 hover:underline">
            {r.name}
          </a>
        </div>
        {r.language && <span className="tag bg-sun-soft">{r.language}</span>}
      </div>
      <p className="mt-2 line-clamp-3 text-[15px]">{r.description || <span className="text-muted">No description.</span>}</p>
      {r.topics.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {r.topics.map((t) => (
            <span key={t} className="tag bg-card">
              #{t}
            </span>
          ))}
        </div>
      )}
      <div className="mt-auto flex flex-wrap items-end gap-x-3 gap-y-2 pt-4 text-sm">
        <span>★ {compact(r.stars)}</span>
        <span>{compact(r.forks)} forks</span>
        <span>{compact(r.openIssues)} open</span>
        <span className="text-muted">{createdAt ? `opened ${ago(createdAt)}` : `pushed ${ago(r.pushedAt)}`}</span>
        <span className="ml-auto">
          <GuideButton owner={r.owner} name={r.name} />
        </span>
      </div>
    </article>
  );
}

function IssueRow({ i }: { i: ExploreIssue }) {
  return (
    <article className="retro flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <p className="text-xs text-muted">
          {i.owner}/<span className="font-semibold text-ink">{i.name}</span> · opened {ago(i.createdAt)} · {i.comments} comment{i.comments === 1 ? "" : "s"}
        </p>
        <a href={i.url} target="_blank" rel="noreferrer" className="mt-0.5 block font-semibold leading-snug underline-offset-4 hover:underline">
          <span className="code text-muted">#{i.number}</span> {i.title}
        </a>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {i.labels.map((l) => (
            <span key={l} className="tag bg-sun-soft">
              {l}
            </span>
          ))}
        </div>
      </div>
      <div className="flex items-start gap-2">
        <SaveIssueButton issue={{ owner: i.owner, name: i.name, number: i.number, title: i.title, url: i.url, labels: i.labels }} />
        <GuideButton owner={i.owner} name={i.name} />
      </div>
    </article>
  );
}
