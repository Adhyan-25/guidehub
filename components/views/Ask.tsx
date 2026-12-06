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
  const scrollDown = () => setTimeout(() => end.current?.scrollIntoView({ behavior: "smooth", block: "end" }), 30);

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
    <div>
      <RepoHeader title="Ask the codebase" />
      <p className="mt-2 max-w-[62ch] text-[15px]">
        Answers use only indexed source and cite the lines they rely on. When the evidence is not there, GuideHub says so.
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        {repo.suggestedQuestions.map((s) => (
          <button key={s} onClick={() => void submit(s)} className="retro-sm lift min-h-[40px] px-4 text-sm font-medium">
            {s}
          </button>
        ))}
      </div>

      <div className="mt-6 space-y-5">
        {thread.length === 0 && (
          <div className="retro flex items-center gap-4 !bg-cream p-5">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full border-[2.5px] border-ink bg-sun">
              <Icon name="chat" />
            </span>
            <p className="text-[15px]">Pick a suggested question or type your own below. Try one the code can't answer, too.</p>
          </div>
        )}
        {thread.map((a, i) => (
          <div key={i} className="space-y-3">
            <div className="ml-auto w-fit max-w-[80%] rounded-2xl rounded-br-md border-[2.5px] border-ink bg-sky px-4 py-2.5 font-medium shadow-[3px_3px_0_var(--color-ink)]">
              {a.question}
            </div>
            <div className="retro max-w-[95%] p-4">
              <div className="flex flex-wrap items-center gap-2">
                <ConfidenceTag level={a.confidence} />
                {a.source === "retrieval" && <span className="tag bg-cream">Retrieved excerpts</span>}
                {a.source === "model" && <span className="tag bg-lilac">Written by {a.model}</span>}
                {a.retrieval && (
                  <span
                    className="tag bg-mint"
                    title="Citations are checked in code: each must point inside a retrieved excerpt whose text still matches the file."
                  >
                    {ENGINE_LABEL[a.retrieval.engine]} · {a.retrieval.excerpts} excerpts ·{" "}
                    {a.retrieval.kept} cite{a.retrieval.kept === 1 ? "" : "s"} checked
                    {a.retrieval.removed > 0 ? ` · ${a.retrieval.removed} removed` : ""}
                  </span>
                )}
              </div>
              <p className="mt-2 text-[15px] leading-relaxed">{a.answer}</p>
              {a.citations.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {a.citations.map((c) => (
                    <CiteLink key={`${c.path}${c.start}`} c={c} />
                  ))}
                </div>
              )}
              {a.citations.slice(0, 2).map((c) => (
                <Excerpt key={`x${c.path}${c.start}`} c={c} />
              ))}
              {a.missingEvidence.length > 0 && (
                <ul className="mt-3 space-y-1 border-t-2 border-dashed border-ink/30 pt-3 text-sm text-muted">
                  {a.missingEvidence.map((m) => (
                    <li key={m}>• {m}</li>
                  ))}
                </ul>
              )}
            </div>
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
        className="retro sticky bottom-0 mt-6 flex items-center gap-2 p-2 pl-4"
      >
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={`Ask about ${repo.name}…`}
          className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted"
          aria-label="Question"
        />
        <button className="btn btn-sun !min-h-[40px] !px-4" type="submit" aria-label="Ask" disabled={busy}>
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
    <div className="code mt-3 overflow-x-auto rounded-xl border-2 border-ink bg-cream py-1.5 text-[12px]">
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
