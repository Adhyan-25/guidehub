// Chunking and retrieval for grounded Q&A.
// Files are cut into 12-line chunks with exact line numbers, ranked with BM25 over
// code-aware tokens, and answers only ever cite chunks that were actually retrieved.

import { fileLines, isValidCitation, resolveCite } from "./cite";
import { isTestPath } from "./import/filter";
import type { Answer, Citation, Repo } from "./types";
import { buildVectorIndex, vectorSearch, type VectorIndex } from "./vector";

export interface Chunk {
  path: string;
  start: number;
  end: number;
  text: string;
}

export const NO_EVIDENCE_SCORE = 2;
const CHUNK = 12;
const OVERLAP = 3;
const STOP = new Set(
  "a an and are as at be by can do does for from how i in is it of on or the this to what when where which who why with you my me there their does".split(
    " ",
  ),
);

/** Light suffix stemmer so "retries", "retrying" and "retry" meet. */
export function stem(t: string): string {
  if (t.length <= 4 || /^\d+$/.test(t)) return t;
  for (const [suf, rep] of [["ies", "y"], ["ing", ""], ["ed", ""], ["es", ""], ["s", ""]] as const) {
    if (t.endsWith(suf) && t.length - suf.length >= 3) {
      if (suf === "s" && /(ss|us|is)$/.test(t)) return t;
      return t.slice(0, -suf.length) + rep;
    }
  }
  return t;
}

/**
 * Code-aware tokens: splits camelCase, PascalCase, snake_case, kebab-case and paths,
 * keeps the joined identifier too, lowercases and stems.
 */
export function tokenize(s: string): string[] {
  const out: string[] = [];
  for (const raw of s.match(/[A-Za-z0-9_]+/g) ?? []) {
    const whole = raw.toLowerCase();
    const parts = raw
      .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
      .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
      .split(/[\s_]+/)
      .map((p) => p.toLowerCase());
    for (const t of new Set([whole, ...parts])) if (t.length > 1 && !STOP.has(t)) out.push(stem(t));
  }
  return out;
}

export function chunkRepo(repo: Repo): Chunk[] {
  const out: Chunk[] = [];
  for (const f of repo.files) {
    const lines = fileLines(f.content);
    for (let i = 0; i < lines.length; i += CHUNK - OVERLAP) {
      const slice = lines.slice(i, i + CHUNK);
      out.push({ path: f.path, start: i + 1, end: i + slice.length, text: `${f.path}\n${slice.join("\n")}` });
      if (i + CHUNK >= lines.length) break;
    }
  }
  return out;
}

export interface Hit {
  chunk: Chunk;
  score: number;
}

interface Index {
  chunks: Chunk[];
  tf: Map<string, number>[];
  len: number[];
  avg: number;
  df: Map<string, number>;
  pathToks: Set<string>[];
}

/**
 * Indexes are cached by slug + commit, not by object: the server loads a fresh Repo object on every
 * request, so an object-keyed cache never hit and every question rebuilt the whole index.
 * The same commit always has the same indexed files. Keeps the most recently used few.
 */
function cached<T>(cache: Map<string, T>, repo: Repo, build: () => T): T {
  const key = `${repo.slug}@${repo.commitSha}`;
  let v = cache.get(key);
  if (v !== undefined) cache.delete(key);
  else v = build();
  cache.set(key, v);
  if (cache.size > 8) cache.delete(cache.keys().next().value!);
  return v;
}

const indexCache = new Map<string, Index>();

function buildIndex(repo: Repo): Index {
  return cached(indexCache, repo, () => buildIndexNow(repo));
}

function buildIndexNow(repo: Repo): Index {
  const chunks = chunkRepo(repo);
  const df = new Map<string, number>();
  const tf = chunks.map((c) => {
    const m = termFreqs(c.text);
    for (const t of m.keys()) df.set(t, (df.get(t) ?? 0) + 1);
    return m;
  });
  const len = tf.map((m) => [...m.values()].reduce((a, b) => a + b, 0));
  const idx: Index = {
    chunks,
    tf,
    len,
    avg: len.reduce((a, b) => a + b, 0) / Math.max(1, len.length),
    df,
    pathToks: chunks.map((c) => new Set(tokenize(c.path))),
  };
  return idx;
}

/** Docs, tests and CI files explain less than source, unless the question asks for them. */
export function kindWeight(path: string, q: Set<string>): number {
  const p = path.toLowerCase();
  if (/(^|\/)(\.github|\.circleci)\//.test(p)) return 0.5;
  if (isTestPath(p)) return q.has("test") ? 1 : 0.6;
  const isDoc = /\.(md|mdx|rst|txt)$/.test(p) || /(^|\/)(docs?|site)\//.test(p);
  if (isDoc) return q.has("doc") || q.has("readme") || q.has("install") || q.has("example") ? 1 : 0.7;
  return 1;
}

const K1 = 1.2;
const B = 0.75;

export interface CorpusStats {
  /** Number of chunks in the whole repository. */
  n: number;
  /** Average token count per chunk. */
  avg: number;
  /** Chunks containing each query term. */
  df: Map<string, number>;
}

function termFreqs(text: string): Map<string, number> {
  const m = new Map<string, number>();
  for (const t of tokenize(text)) m.set(t, (m.get(t) ?? 0) + 1);
  return m;
}

/**
 * BM25 over line-exact chunks with code-aware tokens. Adds a boost when a query term is in
 * the file path, down-weights docs/tests, and keeps at most 2 chunks per file so the top
 * results cover more of the repository. Ranks a whole repo (JSON store) or the candidates
 * Postgres full-text search returned (then `stats` carry the repo-wide counts).
 */
export function rankChunks(chunks: Chunk[], question: string, k: number, stats?: CorpusStats, idx?: Index): Hit[] {
  const qs = [...new Set(tokenize(question))];
  if (!qs.length || !chunks.length) return [];
  const tf = idx?.tf ?? chunks.map((c) => termFreqs(c.text));
  const len = idx?.len ?? tf.map((m) => [...m.values()].reduce((a, b) => a + b, 0));
  const pathToks = idx?.pathToks ?? chunks.map((c) => new Set(tokenize(c.path)));
  const N = stats?.n ?? idx?.chunks.length ?? chunks.length;
  const avg = stats?.avg ?? idx?.avg ?? len.reduce((a, b) => a + b, 0) / len.length;
  const df = new Map(stats?.df ?? idx?.df ?? []);
  // Terms without a known count (e.g. snake_case joins Postgres does not store): count them here.
  for (const t of qs) if (!df.has(t)) df.set(t, tf.filter((m) => m.has(t)).length);
  const qset = new Set(qs);
  const scored: Hit[] = [];
  chunks.forEach((chunk, i) => {
    let score = 0;
    let matched = 0;
    for (const t of qs) {
      const f = tf[i].get(t);
      if (!f) continue;
      matched++;
      const n = Math.max(1, df.get(t) ?? 1);
      const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
      score += (idf * f * (K1 + 1)) / (f + K1 * (1 - B + (B * len[i]) / avg));
      if (pathToks[i].has(t)) score += idf * 0.6;
    }
    if (!score) return;
    score *= kindWeight(chunk.path, qset) * (0.7 + 0.3 * (matched / qs.length));
    scored.push({ chunk, score });
  });
  scored.sort((a, b) => b.score - a.score);
  const perFile = new Map<string, number>();
  const out: Hit[] = [];
  for (const h of scored) {
    const n = perFile.get(h.chunk.path) ?? 0;
    if (n >= 2) continue;
    perFile.set(h.chunk.path, n + 1);
    out.push(h);
    if (out.length >= k) break;
  }
  return out;
}

const vectorCache = new Map<string, VectorIndex>();

export function repoVectors(repo: Repo): VectorIndex {
  return cached(vectorCache, repo, () => buildVectorIndex(buildIndex(repo).chunks));
}

/**
 * Merge two rankings with reciprocal rank fusion (k = 60), keeping the BM25 score as the
 * evidence score so the "no evidence" gate keeps working. Max 2 chunks per file.
 */
export function fuse(keyword: Hit[], vector: Hit[], k: number, vectorWeight = 1): Hit[] {
  const key = (c: Chunk) => `${c.path}:${c.start}`;
  const rrf = new Map<string, { chunk: Chunk; rrf: number; score: number }>();
  keyword.forEach((h, i) => rrf.set(key(h.chunk), { chunk: h.chunk, rrf: 1 / (60 + i), score: h.score }));
  vector.forEach((h, i) => {
    const e = rrf.get(key(h.chunk)) ?? { chunk: h.chunk, rrf: 0, score: 0 };
    e.rrf += vectorWeight / (60 + i);
    rrf.set(key(h.chunk), e);
  });
  const perFile = new Map<string, number>();
  const out: Hit[] = [];
  for (const e of [...rrf.values()].sort((a, b) => b.rrf - a.rrf)) {
    const n = perFile.get(e.chunk.path) ?? 0;
    if (n >= 2) continue;
    perFile.set(e.chunk.path, n + 1);
    out.push({ chunk: e.chunk, score: e.score });
    if (out.length >= k) break;
  }
  return out;
}

const STRONG_KEYWORD_SCORE = 4;

/** Keyword (BM25) and vector search together. The top score is still BM25's, for the evidence gate. */
export function hybridRetrieve(repo: Repo, question: string, k = 3, keyword?: Hit[]): Hit[] {
  const kw = keyword ?? retrieve(repo, question, 30);
  const vec = vectorSearch(repoVectors(repo), question, 30);
  // Strong keyword evidence → trust BM25 as is; weak evidence (vague wording) → blend in the vector ranking.
  // Tuned on lib/eval/qa-set.ts: hit@3 specific 27/29 (same as BM25), vague 12/16 (BM25 alone 9/16).
  const strong = (kw[0]?.score ?? 0) >= STRONG_KEYWORD_SCORE;
  const fused = strong ? kw.slice(0, k) : fuse(kw, vec, k, 0.5);
  // Evidence gate input: keep the best keyword score available even if fusion put another chunk first.
  if (fused.length && kw.length) fused[0] = { ...fused[0], score: Math.max(fused[0].score, kw[0].score) };
  return fused;
}

/** BM25 over every chunk of the repo, in memory (JSON store, samples, static preview). */
export function retrieve(repo: Repo, question: string, k = 3): Hit[] {
  const idx = buildIndex(repo);
  return rankChunks(idx.chunks, question, k, undefined, idx);
}

/** Answers the guide already wrote for common questions (e.g. "how do I run it"), if one matches. */
export function cannedAnswer(repo: Repo, question: string): Answer | null {
  const q = question.toLowerCase();
  const canned = repo.answers.find((a) => a.keywords.every((k) => q.includes(k)));
  if (!canned) return null;
  const citations = canned.cites.map((c) => resolveCite(repo, c)).filter((c) => isValidCitation(repo, c));
  return {
    question,
    answer: canned.answer,
    citations,
    confidence: canned.confidence,
    missingEvidence: canned.missingEvidence ?? [],
    source: "guide",
  };
}

/** Q&A without a model and without a server: guide answers first, then retrieved chunks. */
export function ask(repo: Repo, question: string): Answer {
  const canned = cannedAnswer(repo, question);
  if (canned) return canned;
  const hits = hybridRetrieve(repo, question, 5);
  const a = retrievalAnswer(repo, question, hits);
  if (a.source === "retrieval") a.retrieval = { engine: "hybrid", excerpts: hits.length, kept: a.citations.length, removed: 0 };
  return a;
}

/** Answer without a model: show the retrieved chunks as citations, or say there is no evidence. */
export function retrievalAnswer(repo: Repo, question: string, hits: Hit[], why?: string): Answer {
  const best = hits[0]?.score ?? 0;
  if (!hits.length || best < NO_EVIDENCE_SCORE) {
    return {
      question,
      answer:
        "I could not find evidence for this in the indexed files, so I won't guess. Try naming a file, function or feature, or browse the file explorer.",
      citations: [],
      confidence: "none",
      missingEvidence: ["No indexed chunk matched the question's key terms."],
      source: "none",
    };
  }
  const citations: Citation[] = hits
    .slice(0, 3)
    .map((h) => ({ path: h.chunk.path, start: h.chunk.start, end: h.chunk.end }))
    .filter((c) => isValidCitation(repo, c));
  const files = [...new Set(citations.map((c) => c.path))];
  return {
    question,
    answer: `The closest evidence is in ${files.map((f) => `\`${f}\``).join(", ")}. Open the citations to read the exact lines.`,
    citations,
    confidence: best > 6 ? "medium" : "low",
    missingEvidence: [
      why ??
        (repo.source === "github"
          ? "No model is configured, so this shows the retrieved excerpts without a written answer."
          : "Sample mode: answer text is not generated, only retrieval is real."),
    ],
    source: "retrieval",
  };
}

export interface SearchHit {
  kind: "file" | "symbol";
  path: string;
  label: string;
}

export function searchRepo(repo: Repo, query: string, limit = 8): SearchHit[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const hits: SearchHit[] = [];
  for (const f of repo.files) {
    if (f.path.toLowerCase().includes(q)) hits.push({ kind: "file", path: f.path, label: f.path });
    for (const s of f.symbols) if (s.toLowerCase().includes(q)) hits.push({ kind: "symbol", path: f.path, label: s });
  }
  return hits.slice(0, limit);
}
