// Retrieval quality on the Q&A eval sets: keyword (BM25), vector, and hybrid (both, fused).
// Run: npm run eval:qa
import { existsSync, readFileSync } from "node:fs";
import { QA_SET, VAGUE_SET, type QaCase } from "../lib/eval/qa-set";
import { SAMPLES } from "../lib/samples";
import { NO_EVIDENCE_SCORE, hybridRetrieve, repoVectors, retrieve, type Hit } from "../lib/search";
import type { Repo } from "../lib/types";
import { vectorSearch } from "../lib/vector";

function load(slug: string): Repo | null {
  const s = SAMPLES.find((r) => r.slug === slug);
  if (s) return s;
  const f = `.data/repos/${slug}.json`;
  return existsSync(f) ? (JSON.parse(readFileSync(f, "utf8")) as Repo) : null;
}

const ENGINES: Record<string, (r: Repo, q: string, k: number) => Hit[]> = {
  bm25: (r, q, k) => retrieve(r, q, k),
  vector: (r, q, k) => vectorSearch(repoVectors(r), q, k),
  hybrid: (r, q, k) => hybridRetrieve(r, q, k),
};

const verbose = process.argv.includes("--verbose");

function run(name: string, set: Record<string, QaCase[]>) {
  console.log(`\n== ${name} ==`);
  const rows: string[] = [];
  for (const [engine, fn] of Object.entries(ENGINES)) {
    let n = 0, h3 = 0, neg = 0, negOk = 0;
    for (const [slug, cases] of Object.entries(set)) {
      const repo = load(slug);
      if (!repo) continue;
      for (const c of cases) {
        const hits = fn(repo, c.q, 3);
        if (!c.expect.length) {
          neg++;
          // The gate always uses BM25 evidence, whatever ranks the results.
          const top = retrieve(repo, c.q, 1)[0];
          if (!top || top.score < NO_EVIDENCE_SCORE) negOk++;
          continue;
        }
        n++;
        const ok = hits.some((h) => c.expect.includes(h.chunk.path));
        if (ok) h3++;
        if (verbose && !ok) console.log(`  ${engine} MISS ${slug}: "${c.q}" → ${hits.map((h) => h.chunk.path).join(", ")}`);
      }
    }
    rows.push(`${engine.padEnd(7)} hit@3 ${h3}/${n} (${Math.round((h3 / Math.max(1, n)) * 100)}%)${neg ? `  unanswerable handled ${negOk}/${neg}` : ""}`);
  }
  console.log(rows.join("\n"));
}

run("Specific questions", QA_SET);
run("Vague questions", VAGUE_SET);
