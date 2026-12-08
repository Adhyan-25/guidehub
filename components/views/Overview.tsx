"use client";

import { useState } from "react";
import { resolveCite } from "@/lib/cite";
import { guideToMarkdown, guideToPrintHtml } from "@/lib/export";
import { LiveBar } from "../live";
import { STATIC_PREVIEW, useGuide } from "../state";
import { Chip, CiteLink, CodeArt, Icon, LinkButton, SectionTitle, chipColor, fmtDate, githubUrl, shortSha } from "../ui";

export function RepoHeader({ title }: { title: string }) {
  const { repo } = useGuide();
  return (
    <header>
      <p className="text-sm text-muted">
        {repo.owner}/<span className="font-semibold text-ink">{repo.name}</span> ·{" "}
        {repo.source === "github" ? (
          <a className="underline underline-offset-4" href={githubUrl(repo)} target="_blank" rel="noreferrer">
            public GitHub repository
          </a>
        ) : (
          "sample repository"
        )}{" "}
        <span className="print:hidden">· <ShareLink /></span>
        <span className="print:hidden">
          {" "}
          · <ExportLinks />
        </span>
      </p>
      <h1 className="font-display mt-1 text-[clamp(1.8rem,3vw,2.4rem)] leading-[1.05]">{title}</h1>
      <LiveBar />
    </header>
  );
}

/** Copies (or, on phones, shares) a link that opens this guide for anyone. */
function ShareLink() {
  const { repo } = useGuide();
  const [done, setDone] = useState(false);
  const share = async () => {
    const url = `${window.location.origin}/?g=${encodeURIComponent(repo.slug)}#overview`;
    try {
      if (navigator.share && window.matchMedia("(pointer: coarse)").matches) await navigator.share({ title: `${repo.owner}/${repo.name} on GuideHub`, url });
      else await navigator.clipboard.writeText(url);
      setDone(true);
      setTimeout(() => setDone(false), 1600);
    } catch {
      /* share sheet closed */
    }
  };
  return (
    <button onClick={() => void share()} className="font-semibold text-ink underline underline-offset-4" aria-live="polite">
      {done ? "Link copied ✓" : "Share guide"}
    </button>
  );
}

/** Download the guide as Markdown, or print it (the browser's print dialog saves PDFs). */
function ExportLinks() {
  const { repo } = useGuide();
  const download = () => {
    const url = URL.createObjectURL(new Blob([guideToMarkdown(repo)], { type: "text/markdown" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `${repo.owner}-${repo.name}-guide.md` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  // Prints a dedicated print layout (not the app page) from a hidden frame; "Save as PDF" in the dialog.
  const printPdf = () => {
    const frame = Object.assign(document.createElement("iframe"), { title: "Print guide", srcdoc: guideToPrintHtml(repo) });
    frame.style.cssText = "position:fixed;width:0;height:0;border:0;visibility:hidden";
    frame.onload = async () => {
      const win = frame.contentWindow!;
      await win.document.fonts.ready;
      win.addEventListener("afterprint", () => frame.remove());
      win.focus();
      win.print();
    };
    document.body.appendChild(frame);
  };
  return (
    <>
      <button onClick={download} className="font-semibold text-ink underline underline-offset-4">
        Markdown
      </button>{" "}
      ·{" "}
      <button onClick={printPdf} className="font-semibold text-ink underline underline-offset-4">
        PDF
      </button>
    </>
  );
}

export function OverviewView() {
  const { repo, go } = useGuide();
  const [copied, setCopied] = useState<string | null>(null);

  const copy = async (cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopied(cmd);
      setTimeout(() => setCopied(null), 1400);
    } catch {
      setCopied(null);
    }
  };

  return (
    <div>
      <RepoHeader title={repo.description} />
      <div className="mt-4 flex flex-wrap gap-2.5">
        {repo.stack.map((s) => (
          <Chip key={s} label={s} />
        ))}
      </div>

      <div className="mt-6 grid gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <section className="retro p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-[1.35rem]">What this project does</h2>
            {repo.source === "github" &&
              (repo.generatedBy ? (
                <span className="tag bg-lilac" title="The summary, module notes and reading-path notes were written by a model from cited excerpts.">
                  Written by {repo.generatedBy.model}
                </span>
              ) : (
                <span className="tag bg-cream" title="No model was configured when this guide was built.">
                  From file structure only
                </span>
              ))}
          </div>
          <p className="mt-2 text-[15px] leading-relaxed">{repo.summary}</p>
          <div className="mt-4 flex h-4 overflow-hidden rounded-full border-2 border-ink">
            {repo.languages.map((l) => (
              <div key={l.name} style={{ width: `${l.pct}%`, background: chipColor(l.name) }} title={`${l.name} ${l.pct}%`} />
            ))}
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
            {repo.languages.map((l) => (
              <span key={l.name} className="flex items-center gap-1.5">
                <i className="h-2.5 w-2.5 rounded-full border border-ink" style={{ background: chipColor(l.name) }} />
                {l.name} {l.pct}%
              </span>
            ))}
          </div>
        </section>
        <section className="retro !bg-sun-soft p-5">
          <h2 className="font-display text-[1.35rem]">Analyzed revision</h2>
          <dl className="mt-3 space-y-2 text-sm">
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Commit</dt>
              <dd className="code font-semibold">{shortSha(repo.commitSha)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Branch</dt>
              <dd className="font-medium">{repo.defaultBranch}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Analyzed</dt>
              <dd className="font-medium">{fmtDate(repo.analyzedAt)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Files indexed</dt>
              <dd className="font-medium">{repo.files.length}</dd>
            </div>
            {repo.stats && (
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Skipped</dt>
                <dd className="font-medium">{repo.stats.treeFiles - repo.stats.indexedFiles} of {repo.stats.treeFiles}</dd>
              </div>
            )}
          </dl>
          <p className="mt-3 text-xs text-muted">The guide describes this commit only. Newer changes are not reflected.</p>
          {repo.refresh && (
            <p className="mt-2 text-xs">
              {repo.refresh.mode === "incremental" ? (
                <>
                  <span className="tag bg-mint">Smart refresh</span> re-indexed {repo.refresh.changed} changed and {repo.refresh.removed} removed file
                  {repo.refresh.removed === 1 ? "" : "s"} since <span className="code">{repo.refresh.from?.slice(0, 7)}</span>.
                </>
              ) : (
                <>Full import of {repo.refresh.changed} files.</>
              )}
            </p>
          )}
          {repo.source === "github" && !STATIC_PREVIEW && <RefreshButton />}
        </section>
      </div>

      <SectionTitle action={<LinkButton onClick={() => go("files")}>See all files</LinkButton>}>Run it locally</SectionTitle>
      <ol className="space-y-3">
        {repo.setup.map((s, i) => (
          <li key={s.command} className="retro flex flex-wrap items-center gap-3 p-3 sm:flex-nowrap">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full border-2 border-ink bg-sun font-display">{i + 1}</span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">{s.label}</p>
              <code className="code mt-0.5 block truncate">{s.command}</code>
            </div>
            <CiteLink c={resolveCite(repo, s.cite)} />
            <button className="retro-sm lift grid h-10 w-10 shrink-0 place-items-center" onClick={() => copy(s.command)} aria-label={`Copy ${s.command}`}>
              {copied === s.command ? <Icon name="check" size={17} /> : <Icon name="copy" size={17} />}
            </button>
          </li>
        ))}
      </ol>

      <SectionTitle action={<LinkButton onClick={() => go("architecture")}>See the map</LinkButton>}>Entry points</SectionTitle>
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {repo.entryPoints.map((e) => (
          <div key={e.path} className="retro overflow-hidden">
            <div className="relative">
              <CodeArt seed={e.path} color={repo.color} height={96} />
              <span className="tag absolute left-3 top-3 bg-sun">Entry</span>
            </div>
            <div className="p-3.5">
              <p className="code truncate text-[14px] font-semibold">{e.path}</p>
              <p className="mt-1 text-sm text-muted">{e.role}</p>
              <div className="mt-3">
                <CiteLink c={resolveCite(repo, e.cite)} />
              </div>
            </div>
          </div>
        ))}
      </div>

      <SectionTitle>What the guide could not confirm</SectionTitle>
      <ul className="retro divide-y-2 divide-dashed divide-ink/30 !bg-card">
        {repo.unknowns.map((u) => (
          <li key={u} className="flex gap-3 p-4 text-[15px]">
            <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 border-ink bg-rose text-xs font-bold">?</span>
            {u}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Re-runs the import: unchanged commits come back from the cache, new ones are re-indexed. */
function RefreshButton() {
  const { repo, selectRepo, refreshImported } = useGuide();
  const [state, setState] = useState<{ busy: boolean; note?: string }>({ busy: false });
  const run = async () => {
    setState({ busy: true, note: "Checking GitHub for a newer commit…" });
    try {
      const res = await fetch("/api/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: `https://github.com/${repo.owner}/${repo.name}` }),
      });
      const body = (await res.json()) as { job?: { id: string }; error?: string };
      if (!body.job) throw new Error(body.error ?? "Refresh failed.");
      for (let i = 0; i < 200; i++) {
        await new Promise((r) => setTimeout(r, 700));
        const j = ((await (await fetch(`/api/jobs/${body.job.id}`, { cache: "no-store" })).json()) as {
          job?: { status: string; message: string; error?: string; repoSlug?: string };
        }).job;
        if (!j) throw new Error("Refresh job was lost.");
        setState({ busy: true, note: j.message });
        if (j.status === "failed") throw new Error(j.error ?? "Refresh failed.");
        if (j.status === "done") {
          await refreshImported();
          await selectRepo(j.repoSlug ?? repo.slug);
          setState({ busy: false, note: j.message });
          return;
        }
      }
    } catch (e) {
      setState({ busy: false, note: e instanceof Error ? e.message : "Refresh failed." });
    }
  };
  return (
    <div className="mt-3">
      <button className="btn !min-h-[38px] !text-sm" disabled={state.busy} onClick={run}>
        {state.busy ? "Checking…" : "Check for updates"}
      </button>
      {state.note && <p className="mt-2 text-xs">{state.note}</p>}
    </div>
  );
}
