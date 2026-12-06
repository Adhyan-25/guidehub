"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { HELP_TAGS, checkListing, type DirectoryEntry, type HelpTag } from "@/lib/listings";
import { useAuth } from "../account";
import { ago, compact } from "../live";
import { Reveal } from "../reveal";
import { STATIC_PREVIEW, useGuide } from "../state";
import { Icon, Progress } from "../ui";

/** The public "looking for contributors" directory; refreshes every minute. */
export function useDirectory() {
  const [entries, setEntries] = useState<DirectoryEntry[] | null>(null);
  const load = useCallback(async () => {
    try {
      const r = await fetch(STATIC_PREVIEW ? "./guides/listings.json" : "/api/listings", { cache: "no-store" });
      const b = (await r.json()) as { listings?: DirectoryEntry[] };
      setEntries(b.listings ?? []);
    } catch {
      setEntries((e) => e ?? []);
    }
  }, []);
  useEffect(() => {
    void load();
    if (STATIC_PREVIEW) return;
    const t = setInterval(() => document.visibilityState === "visible" && void load(), 60_000);
    return () => clearInterval(t);
  }, [load]);
  return { entries, reload: load };
}

const TAG_COLOR: Record<HelpTag, string> = {
  docs: "bg-lilac",
  tests: "bg-sky",
  bugs: "bg-rose",
  frontend: "bg-sun-soft",
  backend: "bg-mint",
  design: "bg-rose",
  translations: "bg-cream",
  performance: "bg-sky",
};

export function DirectoryGrid({ entries, onAdd }: { entries: DirectoryEntry[]; onAdd: () => void }) {
  const { selectRepo } = useGuide();
  const shown = entries.filter((e) => e.status !== "failed");
  return (
    <div className="grid grid-cols-1 gap-5 md:grid-cols-2 2xl:grid-cols-3">
      {shown.map((e, i) => (
        <Reveal key={e.slug} delay={(i % 3) * 90}>
          <article className="retro flex h-full flex-col p-5">
            <div className="flex items-start gap-3">
              <span
                className="grid h-12 w-12 shrink-0 place-items-center rounded-full border-[2.5px] border-ink font-display text-lg"
                style={{ background: e.guide?.color ?? "var(--color-sun)" }}
              >
                {e.name.slice(0, 2).toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs text-muted">{e.owner}</p>
                <p className="font-display truncate text-xl leading-tight">{e.name}</p>
                <p className="flex flex-wrap items-center gap-1 text-xs text-muted">
                  listed by @{e.maintainer} · {ago(e.addedAt)}
                  {e.verified ? (
                    <span className="tag bg-mint" title="Signed in with GitHub and has push access">
                      ✓ verified maintainer
                    </span>
                  ) : (
                    <span className="tag bg-cream" title="Listed without GitHub sign-in">
                      unverified
                    </span>
                  )}
                </p>
              </div>
              {e.status === "importing" && <span className="tag animate-pulse bg-sun-soft">Building guide…</span>}
            </div>
            <blockquote className="mt-3 rounded-xl border-2 border-dashed border-ink/40 bg-card px-3 py-2 text-[15px]">“{e.helpWith}”</blockquote>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {e.tags.map((t) => (
                <span key={t} className={`tag ${TAG_COLOR[t]}`}>
                  {t}
                </span>
              ))}
            </div>
            <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-4 text-sm">
              {e.live && (
                <>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="live-dot h-2 w-2 rounded-full border border-ink bg-mint" />★ {compact(e.live.stars)}
                  </span>
                  <span>{compact(e.live.openIssues)} open</span>
                </>
              )}
              {e.guide && <span className="font-semibold">{e.guide.helpCount} help spots</span>}
              {e.guide && (
                <button onClick={() => void selectRepo(e.slug, "contribute")} className="btn btn-sun ml-auto !min-h-[38px] !text-sm">
                  Start helping
                </button>
              )}
            </div>
          </article>
        </Reveal>
      ))}
      <Reveal delay={(shown.length % 3) * 90}>
        <button
          onClick={onAdd}
          className="lift flex h-full min-h-[220px] w-full flex-col items-center justify-center rounded-[18px] border-[2.5px] border-dashed border-ink bg-sun-soft/50 p-5 text-center"
        >
          <span className="grid h-12 w-12 place-items-center rounded-full border-[2.5px] border-ink bg-sun">
            <Icon name="plus" size={24} />
          </span>
          <span className="font-display mt-3 text-xl">Add your repo</span>
          <span className="mt-1 max-w-[30ch] text-sm text-muted">Maintain an open source project? List it and newcomers see exactly where to start.</span>
        </button>
      </Reveal>
    </div>
  );
}

interface JobState {
  status: string;
  stage: string;
  progress: number;
  message: string;
  error?: string;
  repoSlug?: string;
}

export function AddRepoDialog({ onClose, onListed }: { onClose: () => void; onListed: (slug: string) => void }) {
  const { enabled: authOn, user, signInUrl } = useAuth();
  const needSignIn = authOn && !user;
  const [url, setUrl] = useState("");
  const [maintainer, setMaintainer] = useState("");
  const [helpWith, setHelpWith] = useState("");
  const [tags, setTags] = useState<HelpTag[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [job, setJob] = useState<JobState | null>(null);
  const first = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    first.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      if (timer.current) clearInterval(timer.current);
    };
  }, [onClose]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const c = checkListing({ url, maintainer, helpWith, tags }, user?.login);
    if (!c.ok) return setError(c.error);
    if (STATIC_PREVIEW) return setError("This preview has no server, so it can't list repos. Run GuideHub locally or deployed to add yours.");
    setError(null);
    try {
      const r = await fetch("/api/listings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url, maintainer, helpWith, tags }) });
      const b = (await r.json()) as { job?: JobState & { id: string }; error?: string };
      if (!b.job) throw new Error(b.error ?? "Could not add the repo.");
      const id = b.job.id;
      setJob(b.job);
      timer.current = setInterval(async () => {
        const j = ((await (await fetch(`/api/jobs/${id}`, { cache: "no-store" })).json()) as { job?: JobState }).job;
        if (!j) return;
        setJob(j);
        if (j.status === "done" || j.status === "failed") {
          if (timer.current) clearInterval(timer.current);
          if (j.status === "done" && j.repoSlug) onListed(j.repoSlug);
        }
      }, 700);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add the repo.");
    }
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-ink/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby="add-title" className="retro my-8 w-full max-w-lg !bg-paper p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="add-title" className="font-display text-2xl leading-tight">
              Add your repo
            </h2>
            <p className="mt-1 text-sm text-muted">GuideHub builds a cited guide for it and lists it for contributors, with live issues and help spots.</p>
          </div>
          <button onClick={onClose} aria-label="Close" className="retro-sm grid h-9 w-9 shrink-0 place-items-center text-xl leading-none">
            ×
          </button>
        </div>

        {needSignIn && !job ? (
          <div className="mt-5 space-y-3">
            <p className="text-[15px]">Only maintainers can list a repo. Sign in with GitHub and GuideHub checks that you have push access to it.</p>
            <a href={signInUrl("/#home")} className="btn btn-sun inline-flex">
              <Icon name="git" size={16} /> Sign in with GitHub
            </a>
          </div>
        ) : job ? (
          <div className="mt-5" aria-live="polite">
            <p className="font-semibold">{job.status === "done" ? "Listed! Your guide is ready." : job.status === "failed" ? "Import failed" : `${job.stage}…`}</p>
            <div className="mt-2">
              <Progress value={job.status === "done" ? 1 : job.progress} color={job.status === "failed" ? "var(--color-rose)" : "var(--color-sun)"} />
            </div>
            <p className="mt-2 text-sm text-muted">{job.error ?? job.message}</p>
            {(job.status === "done" || job.status === "failed") && (
              <button className="btn btn-sun mt-4" onClick={onClose}>
                {job.status === "done" ? "See it in the directory" : "Close"}
              </button>
            )}
          </div>
        ) : (
          <form onSubmit={submit} className="mt-5 space-y-4">
            <label className="block">
              <span className="text-sm font-semibold">Public GitHub repository</span>
              <input ref={first} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://github.com/you/project" className="retro-sm mt-1 h-11 w-full px-3 outline-none" />
            </label>
            {user ? (
              <p className="rounded-xl border-2 border-ink bg-mint/60 px-3 py-2 text-sm">
                Listing as <strong>@{user.login}</strong>. GuideHub checks that you have push access, then marks the listing as verified.
              </p>
            ) : (
              <label className="block">
                <span className="text-sm font-semibold">Your GitHub username</span>
                <input value={maintainer} onChange={(e) => setMaintainer(e.target.value)} placeholder="@you" className="retro-sm mt-1 h-11 w-full px-3 outline-none" />
              </label>
            )}
            <label className="block">
              <span className="text-sm font-semibold">What would you like help with?</span>
              <textarea
                value={helpWith}
                onChange={(e) => setHelpWith(e.target.value)}
                maxLength={400}
                rows={3}
                placeholder="e.g. More tests for the parser, and docs for the plugin API."
                className="retro-sm mt-1 w-full resize-y px-3 py-2 outline-none"
              />
            </label>
            <fieldset>
              <legend className="text-sm font-semibold">Kinds of help</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {HELP_TAGS.map((t) => {
                  const on = tags.includes(t);
                  return (
                    <button
                      type="button"
                      key={t}
                      aria-pressed={on}
                      onClick={() => setTags(on ? tags.filter((x) => x !== t) : [...tags, t])}
                      className={`rounded-full border-2 border-ink px-3 py-1 text-sm font-medium ${on ? `${TAG_COLOR[t]} shadow-[2px_2px_0_var(--color-ink)]` : "bg-card"}`}
                    >
                      {on ? "✓ " : ""}
                      {t}
                    </button>
                  );
                })}
              </div>
            </fieldset>
            {error && <p role="alert" className="rounded-xl border-2 border-ink bg-rose px-3 py-2 text-sm">{error}</p>}
            <div className="flex flex-wrap items-center gap-3">
              <button type="submit" className="btn btn-sun">
                List my repo
              </button>
              <span className="text-xs text-muted">{user ? "Public repos you can push to." : "Public repos only. Without sign-in the listing shows as unverified."}</span>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
