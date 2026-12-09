"use client";

import { useEffect, useRef, useState } from "react";
import { fileLines } from "@/lib/cite";
import { ask } from "@/lib/search";
import type { Answer, Citation } from "@/lib/types";
import { STATIC_PREVIEW, useGuide } from "../state";
import { CiteLink, ConfidenceTag, Icon } from "../ui";
import { RepoHeader } from "./Overview";

export function AskView() {
  const { repo, pendingQuestion, askQuestion } = useGuide();
  const [q, setQ] = useState("");
  const [thread, setThread] = useState<Answer[]>([]);
  const end = useRef<HTMLDivElement>(null);

  // Reset the conversation when switching repos.
  useEffect(() => setThread([]), [repo.slug]);

  const [busy, setBusy] = useState(false);
  const scrollDown = () => setTimeout(() => end.current?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "end" }), 30);

  const submit = async (text: string) => {
    const t = text.trim();
    if (!t || busy) return;
    setQ("");
    // Imported repos ask the server (model + citation checks); samples and the static preview answer locally.
    if (repo.source === "github" && !STATIC_PREVIEW) {
      setBusy(true);
      scrollDown();
      try {
        const res = await fetch("/api/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug: repo.slug, question: t }) });
        const body = (await res.json()) as { answer?: Answer; error?: string };
        setThread((th) => [...th, body.answer ?? { ...ask(repo, t), missingEvidence: [body.error ?? "The server could not answer, so this is retrieval only."] }]);
      } catch {
        setThread((th) => [...th, { ...ask(repo, t), missingEvidence: ["The server was unreachable, so this is retrieval only."] }]);
      } finally {
        setBusy(false);
      }
    } else {
      setThread((th) => [...th, ask(repo, t)]);
    }
    scrollDown();
  };

  useEffect(() => {
    if (pendingQuestion) {
      void submit(pendingQuestion);
      askQuestion(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingQuestion]);

  return (
    <div className="guide-ask min-w-0">
      <RepoHeader title="Ask the codebase" />
      <p className="mt-2 max-w-[62ch] text-[15px]">
        Answers use only indexed source and cite the lines they rely on. When the evidence is not there, GuideHub says so.
      </p>

      <p className="guide-kicker mt-6">Try a question</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {repo.suggestedQuestions.map((s) => (
          <button key={s} onClick={() => void submit(s)} className="guide-field min-h-11 px-3 py-2 text-left text-sm font-medium">
            {s}
          </button>
        ))}
      </div>

      <div className="mt-6 space-y-5" role="log" aria-label="Repository answers">
        {thread.length === 0 && (
          <div className="guide-panel flex items-center gap-4 p-4">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full border-[2.5px] border-ink bg-sun">
              <Icon name="chat" />
            </span>
            <p className="text-[15px]">Ask where to start, how a feature works, or which file handles it.</p>
          </div>
        )}
        {thread.map((a, i) => (
          <div key={i} className="space-y-3">
            <div className="guide-question ml-auto max-w-[90%] w-fit px-4 py-2.5 font-medium [overflow-wrap:anywhere]">
              {a.question}
            </div>
            <article className="guide-panel min-w-0 p-4 sm:p-6" aria-label="Answer">
              <h2 className="guide-kicker">Answer</h2>
              <p className="mt-2 max-w-[72ch] whitespace-pre-wrap text-base leading-relaxed [overflow-wrap:anywhere]">{a.answer}</p>
              <div className="mt-3 flex flex-wrap items-center gap-2 [overflow-wrap:anywhere]">
                <ConfidenceTag level={a.confidence} />
                {a.source === "retrieval" && <span className="tag bg-cream">Retrieved excerpts</span>}
                {a.source === "model" && <span className="tag bg-lilac !whitespace-normal">Written by {a.model}</span>}
                {a.retrieval && (
                  <span
                    className="tag bg-mint !whitespace-normal"
                    title="Citations are checked in code: each must point inside a retrieved excerpt whose text still matches the file."
                  >
                    {ENGINE_LABEL[a.retrieval.engine]} · {a.retrieval.excerpts} excerpts ·{" "}
                    {a.retrieval.kept} cite{a.retrieval.kept === 1 ? "" : "s"} checked
                    {a.retrieval.removed > 0 ? ` · ${a.retrieval.removed} removed` : ""}
                  </span>
                )}
              </div>
              {a.citations.length > 0 && (
                <section className="guide-sources mt-5 pt-4">
                  <h3 className="font-semibold">Source lines <span className="text-sm text-muted">({a.citations.length})</span></h3>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {a.citations.map((c) => (
                      <CiteLink key={`${c.path}${c.start}`} c={c} />
                    ))}
                  </div>
                  {a.citations.slice(0, 2).map((c) => (
                    <Excerpt key={`x${c.path}${c.start}`} c={c} />
                  ))}
                </section>
              )}
              {a.missingEvidence.length > 0 && (
                <aside className="guide-sources mt-5 pt-4">
                  <h3 className="font-semibold">Evidence limits</h3>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted">
                    {a.missingEvidence.map((m) => <li key={m}>{m}</li>)}
                  </ul>
                </aside>
              )}
            </article>
          </div>
        ))}
        {busy && (
          <div className="retro w-fit animate-pulse p-4 text-[15px]" aria-live="polite">
            Reading the relevant files…
          </div>
        )}
        <div ref={end} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit(q);
        }}
        className="guide-field mt-6 flex items-center gap-2 p-2 pl-3 sm:sticky sm:bottom-2"
      >
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={`Ask about ${repo.name}…`}
          className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted"
          aria-label="Question"
        />
        <button className="guide-primary min-h-11 shrink-0 px-3" type="submit" aria-label="Ask" disabled={busy}>
          <Icon name="send" size={18} /> Ask
        </button>
      </form>
    </div>
  );
}

function Excerpt({ c }: { c: Citation }) {
  const { repo } = useGuide();
  const f = repo.files.find((x) => x.path === c.path);
  if (!f) return null;
  const lines = fileLines(f.content).slice(c.start - 1, Math.min(c.end, c.start + 7));
  return (
    <div className="guide-code code mt-3 max-w-full overflow-x-auto py-2 text-[12px]" tabIndex={0} role="region" aria-label={`Code excerpt from ${c.path}`}>
      {lines.map((l, i) => (
        <div key={i} className="flex min-w-max">
          <span className="w-10 shrink-0 select-none pr-3 text-right text-muted">{c.start + i}</span>
          <span className="whitespace-pre pr-4">{l || " "}</span>
        </div>
      ))}
    </div>
  );
}

const ENGINE_LABEL: Record<string, string> = {
  bm25: "BM25 search",
  "postgres-fts": "Postgres search",
  hybrid: "Hybrid search (BM25 + vectors)",
  "postgres-hybrid": "Postgres + vector search",
};
