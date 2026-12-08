"use client";

import { useEffect, useState } from "react";
import { LANGUAGES, type ExploreIssue } from "@/lib/explore";
import { AVATAR_COUNT, ISSUE_STATUSES, STATUS_LABEL, issueKey, readingStreak, type IssueStatus } from "@/lib/profile";
import { SAMPLES } from "@/lib/samples";
import { SaveIssueButton, useAuth, useProfile } from "../account";
import { ago } from "../live";
import { Reveal } from "../reveal";
import { STATIC_PREVIEW, useGuide } from "../state";
import { Icon, Progress, UserAvatar } from "../ui";
import { search } from "./Explore";
import { RetroSelect } from "../RetroSelect";

const STATUS_COLOR: Record<IssueStatus, string> = { saved: "bg-cream", working: "bg-sky", pr: "bg-lilac", done: "bg-mint" };

/** Reading streak and how far along each guide's reading path you are (kept in this browser). */
function ReadingProgress() {
  const { imported, readFor, readDays, selectRepo } = useGuide();
  const streak = readingStreak(readDays);
  const guides = [
    ...imported.map((r) => ({ slug: r.slug, name: r.name, paths: r.readingPaths })),
    ...SAMPLES.map((r) => ({ slug: r.slug, name: r.name, paths: r.readingPath.map((x) => x.path) })),
  ]
    .filter((g, i, all) => all.findIndex((x) => x.slug === g.slug) === i)
    .map((g) => ({ ...g, done: g.paths.filter((p) => readFor(g.slug).has(p)).length, read: readFor(g.slug).size }))
    .filter((g) => g.read > 0);
  const files = guides.reduce((a, g) => a + g.read, 0);
  return (
    <section>
      <h2 className="font-display text-2xl">Reading progress</h2>
      <p className="mt-1 text-sm text-muted">Tick files off with &ldquo;Mark read&rdquo; in any guide. Read something every day to keep your streak going.</p>
      <div className="mt-3 grid grid-cols-3 gap-3">
        {[
          [streak ? `🔥 ${streak}` : "0", "day streak"],
          [files, files === 1 ? "file read" : "files read"],
          [guides.length, guides.length === 1 ? "guide started" : "guides started"],
        ].map(([n, label]) => (
          <div key={String(label)} className="rounded-2xl border-[2.5px] border-ink bg-sun-soft p-3 shadow-[3px_3px_0_var(--color-ink)]">
            <p className="font-display text-3xl">{n}</p>
            <p className="text-sm">{label}</p>
          </div>
        ))}
      </div>
      {guides.length > 0 && (
        <div className="mt-4 space-y-2">
          {guides.map((g) => (
            <div key={g.slug} className="retro-sm flex items-center gap-3 !rounded-2xl px-4 py-2.5">
              <span className="w-28 shrink-0 truncate font-semibold sm:w-40">{g.name}</span>
              <Progress value={g.paths.length ? g.done / g.paths.length : 0} color="var(--color-sun)" />
              <span className="shrink-0 text-sm">
                {g.done}/{g.paths.length}
              </span>
              <button onClick={() => void selectRepo(g.slug, "reading")} className="shrink-0 text-sm font-semibold underline underline-offset-4">
                {g.done === g.paths.length ? "Review" : "Continue"}
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export function ProfileView() {
  const { user, enabled, signInUrl } = useAuth();
  const { profile, setLanguages, setStatus, setNote, remove, setIdentity, synced } = useProfile();
  const [picking, setPicking] = useState(false);
  const [filter, setFilter] = useState<IssueStatus | "all">("all");
  const { go } = useGuide();
  const counts = Object.fromEntries(ISSUE_STATUSES.map((s) => [s, profile.saved.filter((i) => i.status === s).length])) as Record<IssueStatus, number>;
  const total = profile.saved.length;

  return (
    <div className="space-y-10">
      <header className="retro relative overflow-hidden !bg-lilac/40 p-6 sm:p-8">
        <div className="flex flex-wrap items-center gap-4">
          {user ? (
            <UserAvatar src={user.avatarUrl} size={88} />
          ) : (
            <button onClick={() => setPicking((v) => !v)} className="group relative" aria-expanded={picking} aria-label="Change avatar">
              <UserAvatar index={profile.avatar} seed={profile.name ?? "guest"} size={88} className="transition-transform group-hover:-rotate-6" />
              <span className="tag absolute -bottom-1 -right-2 bg-card">edit</span>
            </button>
          )}
          <div className="min-w-0 flex-1">
            <p className="tag bg-card">Contributor profile</p>
            {user ? (
              <h1 className="font-display mt-2 text-[clamp(1.8rem,3.6vw,2.8rem)] leading-[1.05]">{user.name}</h1>
            ) : (
              <NameField value={profile.name ?? ""} onSave={(name) => setIdentity({ name })} />
            )}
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
        {!user && picking && (
          <div className="mt-5">
            <p className="text-sm font-semibold">Pick your avatar</p>
            <div className="mt-2 flex flex-wrap gap-3">
              {Array.from({ length: AVATAR_COUNT }, (_, i) => (
                <button
                  key={i}
                  aria-pressed={profile.avatar === i}
                  aria-label={`Avatar ${i + 1}`}
                  onClick={() => {
                    setIdentity({ avatar: i });
                    setPicking(false);
                  }}
                  className={`lift rounded-full ${profile.avatar === i ? "outline outline-[3px] outline-offset-4 outline-ink" : ""}`}
                >
                  <UserAvatar index={i} size={52} />
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="mt-6 grid gap-3 sm:grid-cols-4">
          {ISSUE_STATUSES.map((s) => (
            <button
              key={s}
              aria-pressed={filter === s}
              onClick={() => setFilter(filter === s ? "all" : s)}
              title={filter === s ? "Show all issues" : `Show only "${STATUS_LABEL[s]}"`}
              className={`lift rounded-2xl border-[2.5px] border-ink p-3 text-left shadow-[3px_3px_0_var(--color-ink)] ${STATUS_COLOR[s]} ${filter === s ? "outline outline-[3px] outline-offset-2 outline-ink" : ""}`}
            >
              <p className="font-display text-3xl">{counts[s]}</p>
              <p className="text-sm">{STATUS_LABEL[s]}</p>
            </button>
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

      <ReadingProgress />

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
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-display text-2xl">Your issues</h2>
          {filter !== "all" && (
            <button className="tag bg-sun-soft" onClick={() => setFilter("all")}>
              {STATUS_LABEL[filter]} only · show all ✕
            </button>
          )}
        </div>
        {total === 0 ? (
          <div className="retro mt-3 flex flex-wrap items-center gap-3 p-5">
            <p className="flex-1">Nothing saved yet. Press ☆ Save on any issue in Explore, a guide&apos;s Contribute page, or below.</p>
            <button className="btn btn-sun" onClick={() => go("explore")}>
              <Icon name="search" size={16} /> Explore GitHub
            </button>
          </div>
        ) : (
          <div className="mt-3 space-y-3">
            {profile.saved.filter((i) => filter === "all" || i.status === filter).length === 0 && (
              <p className="retro p-4">No issues marked &ldquo;{filter !== "all" && STATUS_LABEL[filter]}&rdquo; yet.</p>
            )}
            {profile.saved.filter((i) => filter === "all" || i.status === filter).map((i) => {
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
                    <div className="text-sm">
                      <RetroSelect
                        label="Status"
                        value={i.status}
                        options={ISSUE_STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] }))}
                        onChange={(s) => setStatus(k, s as IssueStatus)}
                        className={`h-9 min-w-32 ${STATUS_COLOR[i.status]}`}
                      />
                    </div>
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

function NameField({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <input
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => v.trim() !== value && onSave(v.trim())}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      maxLength={40}
      placeholder="Your name"
      aria-label="Your display name"
      className="font-display mt-2 block w-full max-w-md border-b-[3px] border-dashed border-ink/40 bg-transparent text-[clamp(1.8rem,3.6vw,2.8rem)] leading-[1.05] outline-none placeholder:text-ink/40 focus:border-ink"
    />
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
