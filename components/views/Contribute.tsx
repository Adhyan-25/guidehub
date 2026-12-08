"use client";

import { useMemo, useState } from "react";
import { findHelpSpots, issuesSearchUrl, pickIssues, type Effort, type HelpSpot, type Issue, type SpotKind } from "@/lib/contribute";
import { SAMPLES } from "@/lib/samples";
import { SaveIssueButton } from "../account";
import { useLive } from "../live";
import { useGuide } from "../state";
import { CiteLink, Icon, SectionTitle, githubUrl } from "../ui";
import { RepoHeader } from "./Overview";

const KIND: Record<SpotKind, { label: string; color: string }> = {
  todo: { label: "TODO / FIXME", color: "bg-sun-soft" },
  tests: { label: "Needs tests", color: "bg-sky" },
  docs: { label: "Needs docs", color: "bg-lilac" },
  project: { label: "Project setup", color: "bg-mint" },
};

type Filter = "all" | "easy" | SpotKind;

export function ContributeView() {
  const { repo, imported, selectRepo } = useGuide();
  const spots = useMemo(() => findHelpSpots(repo), [repo]);
  const [filter, setFilter] = useState<Filter>("all");
  const shown = spots.filter((s) => filter === "all" || (filter === "easy" ? s.effort === "easy" : s.kind === filter));
  const count = (f: Filter) => spots.filter((s) => f === "all" || (f === "easy" ? s.effort === "easy" : s.kind === f)).length;

  const others = [
    ...imported.map((r) => ({ slug: r.slug, owner: r.owner, name: r.name, help: r.helpCount })),
    ...SAMPLES.map((r) => ({ slug: r.slug, owner: r.owner, name: r.name, help: findHelpSpots(r).length })),
  ]
    .filter((r) => r.slug !== repo.slug && r.help > 0)
    .sort((a, b) => b.help - a.help)
    .slice(0, 6);

  return (
    <div>
      <RepoHeader title="Contribute" />
      <p className="mt-2 max-w-[66ch] text-[15px]">
        Places where {repo.name} could use help, found in the code at this commit. Every spot links to the exact lines, so you can read the
        context before you open an issue or a pull request.
      </p>

      <Issues />

      <SectionTitle>Help spots in the code</SectionTitle>
      <div className="flex flex-wrap gap-2">
        {(["all", "easy", "todo", "tests", "docs", "project"] as Filter[]).filter((f) => f === "all" || count(f) > 0).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            aria-pressed={filter === f}
            className={`retro-sm lift inline-flex items-center gap-2 py-1.5 pl-3.5 pr-1.5 text-sm font-medium ${filter === f ? "!bg-sun-soft" : ""}`}
          >
            {f === "all" ? "All" : f === "easy" ? "Easy first" : KIND[f].label}
            <span className="grid h-6 min-w-6 place-items-center rounded-full border-2 border-ink bg-card px-1 text-[11px] font-bold">{count(f)}</span>
          </button>
        ))}
      </div>
      {shown.length ? (
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {shown.map((s, i) => (
            <SpotCard key={`${s.kind}${s.cite?.path}${s.cite?.start}${i}`} s={s} />
          ))}
        </div>
      ) : (
        <p className="retro mt-4 p-4 text-[15px]">Nothing of this kind was found in the indexed files.</p>
      )}

      {others.length > 0 && (
        <>
          <SectionTitle>Other repos that need help</SectionTitle>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {others.map((r) => (
              <button key={r.slug} onClick={() => selectRepo(r.slug, "contribute")} className="retro-sm lift flex items-center gap-3 p-3 text-left">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full border-[2.5px] border-ink bg-rose">
                  <Icon name="heart" size={18} />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-xs text-muted">{r.owner}</span>
                  <span className="font-display block truncate text-lg leading-tight">{r.name}</span>
                  <span className="text-sm">{r.help} help spots</span>
                </span>
              </button>
            ))}
          </div>
        </>
      )}

    </div>
  );
}

/** "Picked for you": the 3 open issues closest to what this person has read. */
function Picks({ picks }: { picks: { issue: Issue; why: string }[] }) {
  if (!picks.length) return null;
  return (
    <div className="retro !bg-sun-soft p-4">
      <p className="font-display text-lg">Picked for you</p>
      <p className="text-sm text-muted">Starter issues that touch the files you&apos;ve read or are about to read.</p>
      <ol className="mt-3 space-y-2">
        {picks.map(({ issue, why }, n) => (
          <li key={issue.number} className="flex items-start gap-3">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full border-2 border-ink bg-sun text-sm font-bold">{n + 1}</span>
            <span className="min-w-0">
              <a href={issue.url} target="_blank" rel="noreferrer" className="font-semibold leading-snug underline-offset-4 hover:underline">
                <span className="code text-muted">#{issue.number}</span> {issue.title}
              </a>
              <span className="block text-sm text-muted">{why}</span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function EffortTag({ e }: { e: Effort }) {
  return <span className={`tag ${e === "easy" ? "bg-mint" : "bg-cream"}`}>{e === "easy" ? "Easy" : "Medium"}</span>;
}

function SpotCard({ s }: { s: HelpSpot }) {
  const { repo } = useGuide();
  return (
    <div className="retro flex flex-col p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`tag ${KIND[s.kind].color}`}>{KIND[s.kind].label}</span>
        <EffortTag e={s.effort} />
      </div>
      <p className="mt-2 font-semibold leading-snug">{s.title}</p>
      <p className="mt-1 text-sm text-muted">{s.detail}</p>
      <div className="mt-auto flex flex-wrap items-center gap-2 pt-3">
        {s.cite ? <CiteLink c={s.cite} /> : <span className="text-xs text-muted">Repository-wide</span>}
        {s.cite && repo.source === "github" && (
          <a
            href={githubUrl(repo, s.cite.path, s.cite)}
            target="_blank"
            rel="noreferrer"
            className="ml-auto inline-flex items-center gap-1 text-sm font-semibold underline-offset-4 hover:underline"
          >
            GitHub <Icon name="ext" size={14} />
          </a>
        )}
      </div>
    </div>
  );
}

function Issues() {
  const { repo, read } = useGuide();
  const { enabled: live, data, error } = useLive(repo);
  const state: { status: "loading" } | { status: "ok"; issues: Issue[] } | { status: "error"; message: string } = !data
    ? error
      ? { status: "error", message: error }
      : { status: "loading" }
    : data.issuesError
      ? { status: "error", message: data.issuesError }
      : { status: "ok", issues: data.issues };

  const search = repo.source === "github" && (
    <a href={issuesSearchUrl(repo)} target="_blank" rel="noreferrer" className="btn btn-sun inline-flex items-center gap-1.5">
      Find issues on GitHub <Icon name="ext" size={15} />
    </a>
  );

  return (
    <section className="mt-6">
      <SectionTitle action={live && data ? <span className="text-xs text-muted">Live · checks GitHub every minute</span> : undefined}>Open issues for newcomers</SectionTitle>
      {repo.source !== "github" ? (
        <p className="retro p-4 text-[15px]">This is a sample repository, so it has no GitHub issues. The help spots below still come from its code.</p>
      ) : !live ? (
        <div className="retro flex flex-wrap items-center gap-3 p-4 text-[15px]">
          <p className="flex-1">This preview has no server, so it can't load issues. Run the app to see open "good first issue" and "help wanted" issues mapped to files.</p>
          {search}
        </div>
      ) : state.status === "loading" ? (
        <p className="retro animate-pulse p-4 text-[15px]">Loading open issues…</p>
      ) : state.status === "error" ? (
        <div className="retro flex flex-wrap items-center gap-3 p-4 text-[15px]">
          <p className="flex-1">Couldn&apos;t load issues: {state.message}</p>
          {search}
        </div>
      ) : !state.issues.length ? (
        <div className="retro flex flex-wrap items-center gap-3 p-4 text-[15px]">
          <p className="flex-1">No open issues are labelled &quot;good first issue&quot; or &quot;help wanted&quot; right now. Try the help spots below.</p>
          {search}
        </div>
      ) : (
        <div className="space-y-3">
          <Picks picks={pickIssues(state.issues, read, repo.readingPath.map((s) => s.path))} />
          {state.issues.map((i) => (
            <div key={i.number} className="retro p-4">
              <div className="flex flex-wrap items-start gap-2">
                <a href={i.url} target="_blank" rel="noreferrer" className="flex-1 font-semibold leading-snug underline-offset-4 hover:underline">
                  <span className="code text-muted">#{i.number}</span> {i.title}
                </a>
                <span className="text-sm text-muted">{i.comments} comment{i.comments === 1 ? "" : "s"}</span>
                <SaveIssueButton issue={{ owner: repo.owner, name: repo.name, number: i.number, title: i.title, url: i.url, labels: i.labels }} />
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {i.labels.map((l) => (
                  <span key={l} className="tag bg-sun-soft">
                    {l}
                  </span>
                ))}
              </div>
              {i.files.length > 0 && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <span className="text-sm text-muted">Likely files:</span>
                  {i.files.map((c) => (
                    <CiteLink key={`${c.path}${c.start}`} c={c} />
                  ))}
                </div>
              )}
            </div>
          ))}
          <p className="text-sm text-muted">Likely files come from the same search as Ask, using the issue title and text. Check them before you start.</p>
        </div>
      )}
    </section>
  );
}
