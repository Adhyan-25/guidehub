// Milestone 3 + grounded Q&A: use the model adapter on top of the heuristic guide.
// The heuristic guide is always built first and stays as the fallback.

import "server-only";
import { fileLines, isValidCitation } from "../cite";
import { NO_EVIDENCE_SCORE, cannedAnswer, hybridRetrieve, retrievalAnswer, type Hit } from "../search";
import type { Answer, Citation, Repo, SearchEngine } from "../types";
import { getProvider, type Excerpt } from "./index";

const MAX_EXCERPT_CHARS = 60_000;

export function guideExcerpts(repo: Repo): Excerpt[] {
  const wanted: [string, number][] = [];
  const readme = repo.files.find((f) => /^readme(\.md|\.rst|\.txt)?$/i.test(f.path));
  if (readme) wanted.push([readme.path, 120]);
  for (const m of ["package.json", "pyproject.toml", "go.mod", "Cargo.toml", "requirements.txt"]) wanted.push([m, 60]);
  for (const e of repo.entryPoints) wanted.push([e.path, 60]);
  for (const s of repo.readingPath) wanted.push([s.path, 50]);
  for (const m of repo.modules) if (m.paths[0]) wanted.push([m.paths[0], 25]);

  const out: Excerpt[] = [];
  const seen = new Set<string>();
  let chars = 0;
  for (const [path, n] of wanted) {
    if (seen.has(path)) continue;
    const f = repo.files.find((x) => x.path === path);
    if (!f) continue;
    seen.add(path);
    const lines = fileLines(f.content).slice(0, n);
    const text = lines.join("\n");
    if (chars + text.length > MAX_EXCERPT_CHARS) break;
    chars += text.length;
    out.push({ id: `E${out.length + 1}`, path, start: 1, end: lines.length, text });
  }
  return out;
}

function heuristicFacts(repo: Repo): string {
  return JSON.stringify(
    {
      description: repo.description,
      stack: repo.stack,
      setup: repo.setup.map((s) => s.command),
      entryPoints: repo.entryPoints.map((e) => ({ path: e.path, why: e.role })),
      modules: repo.modules.map((m) => ({ id: m.id, name: m.name, files: m.paths.slice(0, 8), uses: m.dependsOn })),
      readingPath: repo.readingPath.map((s) => s.path),
      indexedFiles: repo.files.length,
    },
    null,
    1,
  );
}

/** Returns a copy of the guide with model-written text merged in. Throws ModelError on failure. */
export async function enrichGuide(repo: Repo, signal?: AbortSignal): Promise<Repo> {
  const provider = await getProvider();
  if (!provider) return repo;
  const g = await provider.writeGuide({ repo: `${repo.owner}/${repo.name}`, heuristics: heuristicFacts(repo), excerpts: guideExcerpts(repo), signal });

  const modText = new Map(g.modules.map((m) => [m.id, m.summary.trim()]));
  const teach = new Map(g.readingPath.map((s) => [s.path, s.teaches.trim()]));
  const keepUnknowns = repo.unknowns.filter((u) => !u.startsWith("This guide was assembled"));
  return {
    ...repo,
    summary: g.summary.trim() || repo.summary,
    modules: repo.modules.map((m) => (modText.get(m.id) ? { ...m, summary: modText.get(m.id)! } : m)),
    readingPath: repo.readingPath.map((s) => (teach.get(s.path) ? { ...s, teaches: teach.get(s.path)! } : s)),
    unknowns: [...g.unknowns.map((u) => u.trim()).filter(Boolean).slice(0, 6), ...keepUnknowns],
    generatedBy: { provider: provider.name, model: provider.model, at: new Date().toISOString() },
  };
}

export type SearchFn = (question: string, k: number) => Promise<{ engine: SearchEngine; hits: Hit[] }>;

/** Lines `start..end` of a file, or null when the file or range does not exist. */
function linesOf(repo: Repo, path: string, start: number, end: number): string | null {
  const f = repo.files.find((x) => x.path === path);
  if (!f) return null;
  const lines = fileLines(f.content);
  if (start < 1 || end > lines.length || start > end) return null;
  return lines.slice(start - 1, end).join("\n");
}

/**
 * Grounded Q&A:
 * 1. search chunks (Postgres full-text search or in-memory BM25),
 * 2. check each chunk still matches the stored file (stale index → dropped),
 * 3. ask the model to answer only from those excerpts,
 * 4. keep only citations that point inside an excerpt and resolve to real lines.
 * With no model, it returns the checked excerpts as citations.
 */
export async function groundedAnswer(repo: Repo, question: string, search?: SearchFn): Promise<Answer> {
  const canned = cannedAnswer(repo, question);
  const provider = await getProvider();
  if (canned && !provider) return canned;

  const found = search ? await search(question, 8) : { engine: "hybrid" as const, hits: hybridRetrieve(repo, question, 8) };
  // A chunk is only evidence if its text still equals the file's lines (Postgres rows can be stale).
  const hits = found.hits.filter((h) => {
    const text = linesOf(repo, h.chunk.path, h.chunk.start, h.chunk.end);
    return text !== null && h.chunk.text === `${h.chunk.path}\n${text}`;
  });
  const stale = found.hits.length - hits.length;

  if (!provider || !hits.length || hits[0].score < NO_EVIDENCE_SCORE) {
    if (canned) return canned;
    const a = retrievalAnswer(repo, question, hits);
    if (a.source === "retrieval") a.retrieval = { engine: found.engine, excerpts: hits.length, kept: a.citations.length, removed: stale };
    return a;
  }

  const excerpts: Excerpt[] = hits.map((h, i) => ({
    id: `E${i + 1}`,
    path: h.chunk.path,
    start: h.chunk.start,
    end: h.chunk.end,
    text: linesOf(repo, h.chunk.path, h.chunk.start, h.chunk.end)!,
  }));

  const out = await provider.answer({ repo: `${repo.owner}/${repo.name}`, question, excerpts });
  const byId = new Map(excerpts.map((e) => [e.id, e]));
  const citations: Citation[] = [];
  let removed = 0;
  for (const c of out.citations) {
    const e = byId.get(c.excerpt);
    // Must name a retrieved excerpt and stay inside its lines.
    if (!e || c.start_line > e.end || c.end_line < e.start) {
      removed++;
      continue;
    }
    const start = Math.max(e.start, Math.min(c.start_line, e.end));
    const end = Math.min(e.end, Math.max(start, c.end_line));
    const cite = { path: e.path, start, end };
    if (!isValidCitation(repo, cite)) {
      removed++;
      continue;
    }
    if (!citations.some((x) => x.path === cite.path && x.start === cite.start && x.end === cite.end)) citations.push(cite);
  }
  const missing = [...out.missing_evidence];
  if (removed) missing.push(`${removed} citation${removed > 1 ? "s" : ""} pointed outside the retrieved excerpts and ${removed > 1 ? "were" : "was"} removed.`);
  let confidence = out.confidence;
  if (!citations.length && confidence !== "none") {
    confidence = "low";
    missing.push("The answer has no verifiable citation.");
  }
  return {
    question,
    answer: out.answer,
    citations,
    confidence,
    missingEvidence: missing,
    source: "model",
    model: provider.model,
    retrieval: { engine: found.engine, excerpts: excerpts.length, kept: citations.length, removed },
  };
}
