"use client";

import { useEffect, useState } from "react";
import { LANGUAGES, type ExploreIssue } from "@/lib/explore";
import { ISSUE_STATUSES, STATUS_LABEL, issueKey, type IssueStatus } from "@/lib/profile";
import { SaveIssueButton, useAuth, useProfile } from "../account";
import { ago } from "../live";
import { Reveal } from "../reveal";
import { STATIC_PREVIEW, useGuide } from "../state";
import { Icon, Progress } from "../ui";
import { search } from "./Explore";

const STATUS_COLOR: Record<IssueStatus, string> = { saved: "bg-cream", working: "bg-sky", pr: "bg-lilac", done: "bg-mint" };

export function ProfileView() {
  const { user, enabled, signInUrl } = useAuth();
  const { profile, setLanguages, setStatus, setNote, remove, synced } = useProfile();
  const { go } = useGuide();
  const counts = Object.fromEntries(ISSUE_STATUSES.map((s) => [s, profile.saved.filter((i) => i.status === s).length])) as Record<IssueStatus, number>;
  const total = profile.saved.length;

  return (
    <div className="space-y-10">
      <header className="retro relative overflow-hidden !bg-lilac/40 p-6 sm:p-8">
        <div className="flex flex-wrap items-center gap-4">
          {user ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={user.avatarUrl} alt="" width={64} height={64} className="h-16 w-16 rounded-full border-[3px] border-ink" />
          ) : (
            <span className="grid h-16 w-16 place-items-center rounded-full border-[3px] border-ink bg-sun font-display text-2xl">?</span>
          )}
          <div className="min-w-0 flex-1">
            <p className="tag bg-card">Contributor profile</p>
            <h1 className="font-display mt-2 text-[clamp(1.8rem,3.6vw,2.8rem)] leading-[1.05]">{user ? user.name : "Your contributions"}</h1>
            <p className="mt-1 text-sm">
              {user ? (
                <>
                  @{user.login} · {synced ? "saved to your account" : "syncing…"}
                </>
              ) : (
                <>Saved in this browser only.{enabled ? " Sign in to keep it on every device." : ""}</>
              )}
            </p>
          </div>
          {!user && enabled && (
            <a href={signInUrl("/#profile")} className="btn btn-sun">
              <Icon name="git" size={16} /> Sign in with GitHub
            </a>
          )}
        </div>
        <div className="mt-6 grid gap-3 sm:grid-cols-4">
          {ISSUE_STATUSES.map((s) => (
            <div key={s} className={`retro-sm p-3 ${STATUS_COLOR[s]}`}>
              <p className="font-display text-3xl">{counts[s]}</p>
              <p className="text-sm">{STATUS_LABEL[s]}</p>
            </div>
          ))}
        </div>
        {total > 0 && (
          <div className="mt-4 flex items-center gap-3">
            <Progress value={counts.done / total} color="var(--color-mint)" />
            <span className="shrink-0 text-sm font-semibold">
              {counts.done}/{total} merged
            </span>
          </div>
        )}
      </header>

      <section>
        <h2 className="font-display text-2xl">Languages you want to work in</h2>
        <p className="mt-1 text-sm text-muted">{user ? "First suggested from your own repos. " : ""}Used for &ldquo;Issues for you&rdquo; below.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {LANGUAGES.map((l) => {
            const on = profile.languages.includes(l);
            return (
              <button
                key={l}
                aria-pressed={on}
                onClick={() => setLanguages(on ? profile.languages.filter((x) => x !== l) : [...profile.languages, l].slice(0, 6))}
                className={`rounded-full border-2 border-ink px-3 py-1 text-sm font-medium ${on ? "bg-sun shadow-[2px_2px_0_var(--color-ink)]" : "bg-card hover:bg-sun-soft"}`}
              >
                {on ? "✓ " : ""}
                {l}
              </button>
            );
          })}
        </div>
      </section>

      <section>
        <h2 className="font-display text-2xl">Your issues</h2>
        {total === 0 ? (
          <div className="retro mt-3 flex flex-wrap items-center gap-3 p-5">
            <p className="flex-1">Nothing saved yet. Press ☆ Save on any issue in Explore, a guide&apos;s Contribute page, or below.</p>
            <button className="btn btn-sun" onClick={() => go("explore")}>
              <Icon name="search" size={16} /> Explore GitHub
            </button>
          </div>
        ) : (
          <div className="mt-3 space-y-3">
            {profile.saved.map((i) => {
              const k = issueKey(i);
              return (
                <article key={k} className="retro p-4">
                  <div className="flex flex-wrap items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-muted">
                        {i.owner}/<span className="font-semibold text-ink">{i.name}</span> · saved {ago(i.savedAt)}
                      </p>
                      <a href={i.url} target="_blank" rel="noreferrer" className="font-semibold leading-snug underline-offset-4 hover:underline">
                        <span className="code text-muted">#{i.number}</span> {i.title}
                      </a>
                    </div>
                    <label className="flex items-center gap-2 text-sm">
                      <span className="sr-only">Status</span>
                      <select value={i.status} onChange={(e) => setStatus(k, e.target.value as IssueStatus)} className={`retro-sm h-9 px-2 font-semibold ${STATUS_COLOR[i.status]}`}>
                        {ISSUE_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {STATUS_LABEL[s]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button onClick={() => remove(k)} className="text-sm underline underline-offset-2" aria-label={`Remove ${i.title}`}>
                      Remove
                    </button>
                  </div>
                  <NoteField value={i.note ?? ""} onSave={(v) => setNote(k, v)} />
                </article>
              );
            })}
          </div>
        )}
      </section>

      <ForYou languages={profile.languages} />
    </div>
  );
}

function NoteField({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(value);
  return (
    <input
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => v !== value && onSave(v)}
      maxLength={500}
      placeholder="Notes: branch name, what you tried, who to ask…"
      className="mt-3 w-full rounded-xl border-2 border-dashed border-ink/40 bg-card px-3 py-2 text-sm outline-none focus:border-ink"
    />
  );
}

function ForYou({ languages }: { languages: string[] }) {
  const [state, setState] = useState<{ status: "idle" | "loading" | "error"; issues: ExploreIssue[]; message?: string }>({ status: "idle", issues: [] });
  const key = languages.join(",");
  useEffect(() => {
    if (!languages.length) return setState({ status: "idle", issues: [] });
    const ctl = new AbortController();
    setState({ status: "loading", issues: [] });
    search({ mode: "issues", languages, label: "good-first", sort: "updated" }, ctl.signal)
      .then((r) => setState({ status: "idle", issues: r.issues.slice(0, 10) }))
      .catch((e: Error) => !ctl.signal.aborted && setState({ status: "error", issues: [], message: e.message }));
    return () => ctl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return (
    <section>
      <h2 className="font-display text-2xl">Issues for you</h2>
      <p className="mt-1 text-sm text-muted">Open, unassigned &ldquo;good first issue&rdquo;s in {languages.length ? languages.join(", ") : "your languages"}, most recently updated first.</p>
      <div className="mt-3 space-y-3">
        {!languages.length ? (
          <p className="retro p-4">Pick a language above to get suggestions.</p>
        ) : state.status === "loading" ? (
          <p className="retro animate-pulse p-4">Searching GitHub…</p>
        ) : state.status === "error" ? (
          <p className="retro !bg-rose p-4">{state.message}{STATIC_PREVIEW ? "" : " Try again in a minute."}</p>
        ) : (
          state.issues.map((i, n) => (
            <Reveal key={i.url} delay={n * 40}>
              <article className="retro flex flex-wrap items-center gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-muted">
                    {i.owner}/<span className="font-semibold text-ink">{i.name}</span> · updated {ago(i.updatedAt)}
                  </p>
                  <a href={i.url} target="_blank" rel="noreferrer" className="font-semibold leading-snug underline-offset-4 hover:underline">
                    <span className="code text-muted">#{i.number}</span> {i.title}
                  </a>
                </div>
                <SaveIssueButton issue={{ owner: i.owner, name: i.name, number: i.number, title: i.title, url: i.url, labels: i.labels }} />
              </article>
            </Reveal>
          ))
        )}
      </div>
    </section>
  );
}
