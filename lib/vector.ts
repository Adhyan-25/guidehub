// Local vector search: every chunk becomes a hashed, normalized vector of
//   - code-aware word stems (the same tokens as BM25),
//   - character trigrams of each word (catches "retries" ~ "retry", "serialiser" ~ "serializer"),
//   - concept features from a small code thesaurus ("login" ~ "auth" ~ "token"),
// and questions are matched by cosine similarity. No model download or API key: deterministic,
// fast enough for a few thousand chunks, and runs in the browser for the static preview.
// It sits beside BM25 (lib/search.ts); the two rankings are merged with reciprocal rank fusion.

import { kindWeight, tokenize, type Chunk } from "./search";

const DIM = 2048;

/** Words that mean roughly the same thing in code questions. Each group becomes one feature. */
const CONCEPTS: string[][] = [
  ["auth", "authentication", "authenticate", "authorize", "authorization", "login", "signin", "logout", "credential", "password", "apikey", "token", "bearer", "session", "identity"],
  ["db", "database", "sql", "query", "postgres", "postgresql", "sqlite", "mysql", "table", "schema", "migration", "column", "pool", "orm"],
  ["config", "configuration", "setting", "env", "environment", "option", "dotenv", "variable"],
  ["test", "spec", "assert", "expect", "fixture", "mock"],
  ["error", "errors", "exception", "fail", "failure", "failed", "panic", "throw", "raise", "bail", "invalid"],
  ["retry", "backoff", "attempt", "repeat", "reattempt"],
  ["timeout", "deadline", "abort", "cancel", "wait", "delay", "expire", "expiry", "expiration", "age", "ttl"],
  ["http", "request", "fetch", "response", "client", "server", "endpoint", "api"],
  ["cli", "command", "subcommand", "flag", "argument", "arg", "option", "terminal", "shell"],
  ["complete", "completion", "autocomplete", "bash", "zsh", "fish", "powershell"],
  ["render", "draw", "drawing", "canvas", "paint", "stroke", "ui", "component", "view", "display"],
  ["color", "colour", "palette", "hue", "swatch"],
  ["start", "entry", "main", "bootstrap", "init", "startup", "launch", "boot"],
  ["log", "logging", "logger", "debug", "trace", "print"],
  ["cache", "memo", "memoize", "store", "persist", "save", "storage", "localstorage"],
  ["parse", "parser", "decode", "deserialize", "load", "loads", "read"],
  ["serialize", "encode", "dump", "dumps", "marshal", "stringify", "compress"],
  ["sign", "signature", "signer", "hmac", "digest", "hash", "tamper", "tampering", "verify", "integrity", "unsign"],
  ["route", "router", "routing", "handler", "path", "middleware"],
  ["install", "setup", "build", "run", "dependency", "package"],
  ["doc", "docs", "documentation", "readme", "guide", "man", "manpage", "markdown"],
  ["schedule", "scheduled", "cron", "job", "periodic", "daily", "interval", "timer", "digest"],
  ["context", "wrap", "annotate"],
  ["require", "required", "mutually", "exclusive", "group", "constraint"],
];

function fnv(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

let conceptMap: Map<string, number[]> | null = null;
/** Built on first use (lib/search.ts and this file import each other). */
function conceptOf(t: string): number[] {
  if (!conceptMap) {
    conceptMap = new Map();
    CONCEPTS.forEach((g, i) => {
      for (const w of g) for (const x of tokenize(w)) conceptMap!.set(x, [...(conceptMap!.get(x) ?? []), i]);
    });
  }
  return conceptMap.get(t) ?? [];
}

/** Sparse features of a text: feature hash → raw weight. */
export function features(text: string): Map<number, number> {
  const f = new Map<number, number>();
  const add = (k: string, w: number) => {
    const h = fnv(k) % DIM;
    f.set(h, (f.get(h) ?? 0) + w);
  };
  for (const t of tokenize(text)) {
    add(`w:${t}`, 1);
    if (t.length >= 5) for (let i = 0; i + 3 <= t.length; i++) add(`g:${t.slice(i, i + 3)}`, 0.25);
    for (const c of conceptOf(t)) add(`c:${c}`, 1.5);
  }
  return f;
}

/** Sparse unit vector: only the non-zero slots (a chunk uses a few hundred of the 2,048). */
export interface SparseVec {
  keys: Uint16Array;
  vals: Float32Array;
}

export interface VectorIndex {
  chunks: Chunk[];
  vecs: SparseVec[];
  idf: Float32Array;
}

function vectorize(f: Map<number, number>, idf: Float32Array): SparseVec {
  const keys = Uint16Array.from(f.keys());
  const vals = Float32Array.from(f.values(), (w, i) => (1 + Math.log(w)) * idf[keys[i]]);
  const norm = Math.sqrt(vals.reduce((a, x) => a + x * x, 0)) || 1;
  for (let i = 0; i < vals.length; i++) vals[i] /= norm;
  return { keys, vals };
}

/** A chunk's features: its text, plus its file path counted twice (names say a lot about purpose). */
function chunkFeatures(c: Chunk): Map<number, number> {
  const f = features(c.text);
  for (const [k, w] of features(c.path)) f.set(k, (f.get(k) ?? 0) + 2 * w);
  return f;
}

export function buildVectorIndex(chunks: Chunk[]): VectorIndex {
  const feats = chunks.map(chunkFeatures);
  const df = new Float32Array(DIM);
  for (const f of feats) for (const k of f.keys()) df[k]++;
  const idf = new Float32Array(DIM);
  for (let k = 0; k < DIM; k++) idf[k] = Math.log(1 + (chunks.length + 1) / (df[k] + 1));
  return { chunks, vecs: feats.map((f) => vectorize(f, idf)), idf };
}

/** Chunks by cosine similarity to the question (best first). */
export function vectorSearch(idx: VectorIndex, question: string, k: number): { chunk: Chunk; score: number }[] {
  const qf = features(question);
  if (!qf.size) return [];
  const sq = vectorize(qf, idx.idf);
  const q = new Float32Array(DIM);
  sq.keys.forEach((k, i) => (q[k] = sq.vals[i]));
  const qset = new Set(tokenize(question));
  const scored = idx.vecs.map((v, i) => {
    let s = 0;
    for (let j = 0; j < v.keys.length; j++) s += q[v.keys[j]] * v.vals[j];
    return { chunk: idx.chunks[i], score: s * kindWeight(idx.chunks[i].path, qset) };
  });
  return scored.filter((x) => x.score > 0).sort((a, b) => b.score - a.score).slice(0, k);
}
