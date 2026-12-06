"use client";

import { useEffect, useRef, useState } from "react";
import { parseGitHubUrl } from "@/lib/github";
import { SAMPLES, findSample } from "@/lib/samples";
import type { Repo } from "@/lib/types";
import { STATIC_PREVIEW, useGuide, type RepoSummary } from "../state";
import { useAuth } from "../account";
import { Reveal } from "../reveal";
import { Chip, CodeArt, Icon, SectionTitle, fmtDate } from "../ui";
import { AddRepoDialog, DirectoryGrid, useDirectory } from "./Directory";

const STAGES = [
  { name: "Validate", detail: "Check the URL and normalize owner/name" },
  { name: "Discover", detail: "Read metadata, default branch and head commit" },
  { name: "Download", detail: "Fetch the archive for that exact commit" },
  { name: "Filter", detail: "Skip dependencies, builds, binaries, huge files" },
  { name: "Parse", detail: "Detect stack, setup, entry points, imports" },
  { name: "Explain", detail: "Model writes the summary and file notes (if configured)" },
  { name: "Index", detail: "Chunk with exact line ranges, save the guide" },
];

interface JobView {
  stage: string;
  progress: number;
  message: string;
  status: "queued" | "running" | "done" | "failed";
  error?: string;
  repoSlug?: string;
}

export function HomeView() {
  const { selectRepo, imported, refreshImported, go } = useGuide();
  const [url, setUrl] = useState("");
  const [msg, setMsg] = useState<{ tone: "error" | "info"; text: string } | null>(null);
  const [job, setJob] = useState<{ label: string; view: JobView } | null>(null);
  const [filter, setFilter] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const { entries, reload } = useDirectory();
  const { user } = useAuth();
  const [mine, setMine] = useState<RepoSummary[]>([]);
  useEffect(() => {
    if (!user) return setMine([]);
    fetch("/api/me/guides", { cache: "no-store" })
      .then((r) => r.json())
      .then((b: { repos?: RepoSummary[] }) => setMine(b.repos ?? []))
      .catch(() => {});
  }, [user, imported]);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearInterval(timer.current);
    },
    [],
  );

  const finish = async (slug: string) => {
    await refreshImported();
    setTimeout(() => {
      setJob(null);
      void selectRepo(slug);
    }, 500);
  };

  /** Built-in samples replay the pipeline locally; nothing is fetched. */
  const replaySample = (sample: Repo) => {
    let i = 0;
    setJob({ label: `${sample.owner}/${sample.name}`, view: { stage: STAGES[0].name, progress: 0, message: "Sample replay", status: "running" } });
    timer.current = setInterval(() => {
      i++;
      if (i >= STAGES.length) {
        if (timer.current) clearInterval(timer.current);
        setJob((j) => j && { ...j, view: { ...j.view, status: "done", progress: 1, stage: "Index" } });
        void finish(sample.slug);
        return;
      }
      setJob((j) => j && { ...j, view: { ...j.view, stage: STAGES[i].name, progress: i / STAGES.length } });
    }, 380);
  };

  const start = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const parsed = parseGitHubUrl(url);
    if (!parsed.ok) return setMsg({ tone: "error", text: parsed.error });
    setMsg(null);
    const sample = findSample(parsed.owner, parsed.name);
    if (sample) return replaySample(sample);
    if (STATIC_PREVIEW) {
      return setMsg({
        tone: "info",
        text: `${parsed.owner}/${parsed.name} looks valid. This hosted preview has no server, so it can't import new repos. Open one of the imported guides below (real repos, imported ahead of time), or run the app locally (npm run dev) to import any public repo.`,
      });
    }

    const label = `${parsed.owner}/${parsed.name}`;
    setJob({ label, view: { stage: "Validate", progress: 0.02, message: "Starting", status: "running" } });
    try {
      const res = await fetch("/api/import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url }) });
      const body = (await res.json()) as { job?: JobView & { id: string }; error?: string };
      if (!body.job) throw new Error(body.error ?? "The import could not start.");
      const id = body.job.id;
      setJob({ label, view: body.job });
      timer.current = setInterval(async () => {
        try {
          const r = await fetch(`/api/jobs/${id}`, { cache: "no-store" });
          const j = ((await r.json()) as { job?: JobView }).job;
          if (!j) throw new Error("The import job was lost. Try again.");
          setJob({ label, view: j });
          if (j.status === "done" && j.repoSlug) {
            if (timer.current) clearInterval(timer.current);
            void finish(j.repoSlug);
          } else if (j.status === "failed") {
            if (timer.current) clearInterval(timer.current);
          }
        } catch (err) {
          if (timer.current) clearInterval(timer.current);
          setJob(null);
          setMsg({ tone: "error", text: err instanceof Error ? err.message : "Lost contact with the server." });
        }
      }, 700);
    } catch (err) {
      setJob(null);
      setMsg({ tone: "error", text: err instanceof Error ? err.message : "The import could not start." });
    }
  };

  const stacks = [...new Set([...imported, ...SAMPLES].flatMap((r) => r.stack.slice(0, 3)))].slice(0, 8);
  const shown = filter ? SAMPLES.filter((r) => r.stack.includes(filter)) : SAMPLES;
  const helpTotal = imported.reduce((a, r) => a + r.helpCount, 0);
  const listed = (entries ?? []).filter((e) => e.status === "listed").length;

  return (
    <div className="space-y-20 sm:space-y-28">
      {/* ---------- hero ---------- */}
      <section className="retro relative flex min-h-[min(78dvh,720px)] flex-col justify-center overflow-hidden !bg-sun-soft">
        <div aria-hidden className="pointer-events-none absolute inset-0 hidden md:block">
          <div className="float absolute -right-12 -top-14 h-56 w-56 rounded-full border-[2.5px] border-ink bg-sun" />
          <div className="float absolute right-28 top-24 h-24 w-20 rounded-lg border-[2.5px] border-ink bg-card shadow-[4px_4px_0_var(--color-ink)]" style={{ ["--r" as string]: "12deg", animationDelay: "-1s" }} />
          <div className="float absolute right-10 top-40 h-24 w-20 rounded-lg border-[2.5px] border-ink bg-rose shadow-[4px_4px_0_var(--color-ink)]" style={{ ["--r" as string]: "-7deg", animationDelay: "-2.5s" }} />
          <div className="float absolute bottom-10 right-40 h-16 w-16 rounded-full border-[2.5px] border-ink bg-sky" style={{ animationDelay: "-3.5s" }} />
          <div className="float absolute bottom-24 right-12 h-10 w-28 rounded-full border-[2.5px] border-ink bg-mint" style={{ ["--r" as string]: "8deg", animationDelay: "-1.8s" }} />
        </div>
        <div className="relative p-6 sm:p-10 md:pr-[300px]">
          <span className="tag bg-card !whitespace-normal">For new contributors and the maintainers who want them</span>
          <h1 className="font-display mt-4 max-w-[16ch] text-[clamp(2.4rem,6vw,4.6rem)] leading-[0.98] [text-wrap:balance]">
            Read any codebase like you <span className="marker">wrote it.</span>
          </h1>
          <p className="mt-5 max-w-[54ch] text-[17px]">
            Paste a public GitHub repo. GuideHub maps it, answers your questions with the exact lines as proof, and shows where you can help first.
          </p>
          {!job ? (
            <form onSubmit={start} className="mt-7 flex max-w-2xl flex-col gap-3 sm:flex-row">
              <label className="retro-sm flex h-14 min-h-14 min-w-0 shrink-0 items-center gap-2 pl-4 pr-2 sm:flex-1">
                <Icon name="git" />
                <input
                  value={url}
                  onChange={(e) => {
                    setUrl(e.target.value);
                    setMsg(null);
                  }}
                  placeholder="https://github.com/owner/repo"
                  className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted"
                  aria-label="GitHub repository URL"
                />
              </label>
              <button className="btn btn-sun h-14 !px-6 !text-base" type="submit">
                Build guide
              </button>
            </form>
          ) : (
            <ImportProgress
              label={job.label}
              job={job.view}
              onDismiss={() => {
                setJob(null);
                setMsg(null);
              }}
            />
          )}
          {msg && (
            <p role="status" className={`mt-3 max-w-[60ch] rounded-xl border-2 border-ink px-3 py-2 text-sm ${msg.tone === "error" ? "bg-rose" : "bg-card"}`}>
              {msg.text}
            </p>
          )}
          <div className="mt-5 flex flex-wrap items-center gap-3 text-sm">
            <button onClick={() => go("explore")} className="btn !min-h-[42px]">
              <Icon name="search" size={16} /> Explore GitHub
            </button>
            <button onClick={() => setAdding(true)} className="btn !min-h-[42px]">
              <Icon name="plus" size={16} /> Add your repo
            </button>
            <span>
              or try{" "}
              {SAMPLES.map((r, i) => (
                <span key={r.slug}>
                  {i > 0 && " / "}
                  <button className="code font-semibold underline underline-offset-4" onClick={() => setUrl(`https://github.com/${r.owner}/${r.name}`)}>
                    {r.name}
                  </button>
                </span>
              ))}
            </span>
          </div>
          <dl className="mt-9 flex flex-wrap gap-3">
            {[
              [imported.length + SAMPLES.length, "guides"],
              [listed, "repos looking for help"],
              [helpTotal, "help spots found"],
            ].map(([n, label]) => (
              <div key={label} className="retro-sm px-4 py-2">
                <dt className="sr-only">{label}</dt>
                <dd>
                  <span className="font-display text-2xl">{n}</span> <span className="text-sm">{label}</span>
                </dd>
              </div>
            ))}
          </dl>
        </div>
        <a href="#how" onClick={(e) => { e.preventDefault(); document.getElementById("how")?.scrollIntoView({ behavior: "smooth" }); }} className="nudge absolute bottom-4 left-1/2 hidden -translate-x-1/2 flex-col items-center text-xs font-semibold sm:flex">
          Scroll
          <span className="mt-1 grid h-8 w-8 place-items-center rounded-full border-2 border-ink bg-card">
            <Icon name="back" size={16} className="-rotate-90" />
          </span>
        </a>
      </section>

      {/* ---------- how it works ---------- */}
      <section id="how" className="scroll-mt-6">
        <Reveal>
          <p className="tag bg-sky">How it works</p>
          <h2 className="font-display mt-3 max-w-[22ch] text-[clamp(1.8rem,3.6vw,2.8rem)] leading-[1.05]">From “where do I even start?” to your first pull request.</h2>
        </Reveal>
        <div className="mt-8 grid gap-5 md:grid-cols-3">
          {[
            { n: 1, color: "bg-sun", icon: "git", title: "Paste a repo", text: "GuideHub downloads one exact commit, skips the noise, and finds the stack, entry points and modules." },
            { n: 2, color: "bg-sky", icon: "chat", title: "Read with receipts", text: "Overview, reading path, architecture map and Q&A. Every claim opens the file and lines it came from." },
            { n: 3, color: "bg-rose", icon: "heart", title: "Find where to help", text: "Live good-first issues mapped to files, plus TODOs, untested code and missing docs, each with a link." },
          ].map((c, i) => (
            <Reveal key={c.n} delay={i * 120}>
              <div className="retro h-full p-6">
                <div className="flex items-center justify-between">
                  <span className={`grid h-12 w-12 place-items-center rounded-full border-[2.5px] border-ink ${c.color}`}>
                    <Icon name={c.icon} />
                  </span>
                  <span className="font-display text-5xl text-ink/15">0{c.n}</span>
                </div>
                <h3 className="font-display mt-4 text-2xl">{c.title}</h3>
                <p className="mt-2 text-[15px]">{c.text}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ---------- directory ---------- */}
      <section>
        <Reveal className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="tag bg-rose">Open source directory</p>
            <h2 className="font-display mt-3 max-w-[22ch] text-[clamp(1.8rem,3.6vw,2.8rem)] leading-[1.05]">Repos looking for contributors</h2>
            <p className="mt-2 max-w-[56ch] text-[15px]">
              Listed by their maintainers. {STATIC_PREVIEW ? "Snapshot in this preview." : "Stars and issues are live from GitHub and refresh every minute."}
            </p>
          </div>
          <button onClick={() => setAdding(true)} className="btn btn-sun">
            <Icon name="plus" size={16} /> Add your repo
          </button>
        </Reveal>
        <div className="mt-8">{entries === null ? <p className="retro animate-pulse p-5">Loading the directory…</p> : <DirectoryGrid entries={entries} onAdd={() => setAdding(true)} />}</div>
      </section>

      {/* ---------- explore teaser ---------- */}
      <Reveal as="section">
        <div className="retro grid items-center gap-6 !bg-sky/40 p-6 sm:p-10 md:grid-cols-[1fr_auto]">
          <div>
            <p className="tag bg-card">Live from GitHub</p>
            <h2 className="font-display mt-3 max-w-[22ch] text-[clamp(1.8rem,3.6vw,2.8rem)] leading-[1.05]">Browse every public repo that wants help</h2>
            <p className="mt-2 max-w-[56ch] text-[15px]">
              Search GitHub for projects with open &ldquo;good first issue&rdquo; and &ldquo;help wanted&rdquo; issues. Filter by language and topic, then build a guide in one click.
            </p>
          </div>
          <button onClick={() => go("explore")} className="btn btn-sun !px-6">
            <Icon name="search" size={16} /> Explore GitHub
          </button>
        </div>
      </Reveal>

      {/* ---------- guides ---------- */}
      <section>
        <Reveal>
          <p className="tag bg-mint">Guides</p>
          <h2 className="font-display mt-3 text-[clamp(1.8rem,3.6vw,2.8rem)] leading-[1.05]">Pick up where you left off</h2>
          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            <Chip label="All" active={!filter} onClick={() => setFilter(null)} />
            {stacks.map((s) => (
              <Chip key={s} label={s} active={filter === s} onClick={() => setFilter(filter === s ? null : s)} />
            ))}
          </div>
        </Reveal>

        {user && mine.length > 0 && (
          <>
            <SectionTitle>My guides</SectionTitle>
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {mine.map((r, i) => (
                <Reveal key={r.slug} delay={(i % 3) * 90}>
                  <ImportedCard r={r} onOpen={() => void selectRepo(r.slug)} />
                </Reveal>
              ))}
            </div>
          </>
        )}

        {imported.length > 0 && (
          <>
            <SectionTitle>{STATIC_PREVIEW ? "Imported guides (snapshots)" : "Imported guides"}</SectionTitle>
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {imported
                .filter((r) => !filter || r.stack.includes(filter))
                .map((r, i) => (
                  <Reveal key={r.slug} delay={(i % 3) * 90}>
                    <ImportedCard r={r} onOpen={() => void selectRepo(r.slug)} />
                  </Reveal>
                ))}
            </div>
          </>
        )}

        <SectionTitle>Sample guides</SectionTitle>
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((r, i) => (
            <Reveal key={r.slug} delay={i * 90}>
              <button onClick={() => void selectRepo(r.slug)} className="retro lift w-full overflow-hidden text-left">
                <div className="relative">
                  <CodeArt seed={r.slug + "card"} color={r.color} height={120} lang={r.stack[0]} />
                  <span className="tag absolute left-3 top-3 bg-mint">Sample</span>
                </div>
                <div className="p-3.5">
                  <p className="text-xs text-muted">{r.owner}</p>
                  <p className="font-display text-lg leading-tight">{r.name}</p>
                  <p className="mt-1 line-clamp-2 text-sm text-muted">{r.description}</p>
                  <div className="mt-3 flex items-center justify-between text-xs">
                    <span>
                      {r.files.length} files · {r.readingPath.reduce((a, s) => a + s.minutes, 0)} min path
                    </span>
                    <span className="code font-semibold">{r.commitSha.slice(0, 7)}</span>
                  </div>
                </div>
              </button>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ---------- pipeline ---------- */}
      <section>
        <Reveal>
          <p className="tag bg-lilac">Under the hood</p>
          <h2 className="font-display mt-3 text-[clamp(1.8rem,3.6vw,2.8rem)] leading-[1.05]">How a guide is built</h2>
        </Reveal>
        <ol className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7">
          {STAGES.map((s, i) => (
            <Reveal as="li" key={s.name} delay={i * 70} className="retro p-3">
              <span className="grid h-8 w-8 place-items-center rounded-full border-2 border-ink bg-sun font-display">{i + 1}</span>
              <p className="font-display mt-2 text-lg">{s.name}</p>
              <p className="text-xs text-muted">{s.detail}</p>
            </Reveal>
          ))}
        </ol>
      </section>

      {/* ---------- closing CTA ---------- */}
      <Reveal as="section">
        <div className="retro relative overflow-hidden !bg-ink p-8 text-paper sm:p-12">
          <div aria-hidden className="float absolute -bottom-10 -right-6 h-40 w-40 rounded-full border-[2.5px] border-paper bg-sun" />
          <h2 className="font-display relative max-w-[20ch] text-[clamp(1.8rem,3.6vw,2.8rem)] leading-[1.05]">Maintain an open source project?</h2>
          <p className="relative mt-3 max-w-[52ch] text-[16px] text-paper/85">
            List it in one minute. Newcomers get a cited guide, live issues and a map of where to help, so they arrive ready.
          </p>
          <button onClick={() => setAdding(true)} className="btn btn-sun relative mt-6">
            <Icon name="plus" size={16} /> Add your repo
          </button>
        </div>
      </Reveal>

      {adding && (
        <AddRepoDialog
          onClose={() => setAdding(false)}
          onListed={() => {
            void reload();
            void refreshImported();
          }}
        />
      )}
    </div>
  );
}

function ImportProgress({ label, job, onDismiss }: { label: string; job: JobView; onDismiss: () => void }) {
  const idx = Math.max(0, STAGES.findIndex((s) => s.name === job.stage));
  const failed = job.status === "failed";
  const done = job.status === "done";
  return (
    <div className={`retro mt-5 p-4 min-[1400px]:mr-40 ${failed ? "!bg-rose" : ""}`} aria-live="polite">
      <div className="flex items-start justify-between gap-3">
        <p className="font-semibold">
          {failed ? "Import failed for " : done ? "Guide ready for " : "Building a guide for "}
          <span className="code">{label}</span>
        </p>
        {failed && (
          <button className="btn !min-h-[34px] !px-3 !text-sm" onClick={onDismiss}>
            Try again
          </button>
        )}
      </div>
      <ul className="mt-3 grid gap-1.5 sm:grid-cols-4">
        {STAGES.map((s, i) => {
          const state = done || i < idx ? "done" : i === idx ? (failed ? "failed" : "active") : "todo";
          return (
            <li key={s.name} className="flex items-center gap-2 text-sm">
              <span
                className={`grid h-6 w-6 place-items-center rounded-full border-2 border-ink text-xs font-bold ${
                  state === "done" ? "bg-mint" : state === "active" ? "animate-pulse bg-sun" : state === "failed" ? "bg-card" : "bg-card"
                }`}
              >
                {state === "done" ? <Icon name="check" size={13} /> : state === "failed" ? "!" : null}
              </span>
              <span className={state === "todo" ? "text-muted" : ""}>{s.name}</span>
            </li>
          );
        })}
      </ul>
      <div className="mt-3 h-2.5 overflow-hidden rounded-full border-2 border-ink bg-card">
        <div className="h-full bg-sun transition-[width] duration-500" style={{ width: `${Math.round((done ? 1 : job.progress) * 100)}%` }} />
      </div>
      <p className="mt-2 text-sm">{failed ? job.error : job.message}</p>
    </div>
  );
}

function ImportedCard({ r, onOpen }: { r: RepoSummary; onOpen: () => void }) {
  return (
    <button onClick={onOpen} className="retro lift h-full w-full overflow-hidden text-left">
      <div className="relative">
        <CodeArt seed={r.slug + "card"} color={r.color} height={120} lang={r.stack[0]} />
        <span className="tag absolute left-3 top-3 bg-sun">GitHub</span>
      </div>
      <div className="p-3.5">
        <p className="text-xs text-muted">{r.owner}</p>
        <p className="font-display text-lg leading-tight">{r.name}</p>
        <p className="mt-1 line-clamp-2 text-sm text-muted">{r.description}</p>
        <div className="mt-3 flex items-center justify-between text-xs">
          <span>
            {r.fileCount} files · {fmtDate(r.analyzedAt)}
          </span>
          {r.helpCount > 0 ? (
            <span className="tag bg-rose" title="Places in the code where you can help">
              {r.helpCount} help spots
            </span>
          ) : (
            <span className="code font-semibold">{r.commitSha.slice(0, 7)}</span>
          )}
        </div>
      </div>
    </button>
  );
}
