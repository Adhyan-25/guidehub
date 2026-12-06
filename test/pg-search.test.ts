// Postgres full-text search, checked against the same eval set.
// Runs only when TEST_DATABASE_URL points at a throwaway database.
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { QA_SET } from "@/lib/eval/qa-set";
import { groundedAnswer } from "@/lib/model/enrich";
import { SAMPLES } from "@/lib/samples";
import type { Repo } from "@/lib/types";

const url = process.env.TEST_DATABASE_URL;

function load(slug: string): Repo | null {
  const s = SAMPLES.find((r) => r.slug === slug);
  if (s) return s;
  const f = `.data/repos/${slug}.json`;
  return existsSync(f) ? (JSON.parse(readFileSync(f, "utf8")) as Repo) : null;
}

describe.skipIf(!url)("postgres search", () => {
  it("indexes repos and finds expected files in the top 3", async () => {
    process.env.DATABASE_URL = url;
    const { getStore } = await import("@/lib/store");
    const store = getStore();
    expect(store.kind).toBe("postgres");
    let n = 0;
    let ok = 0;
    for (const [slug, cases] of Object.entries(QA_SET)) {
      const repo = load(slug);
      if (!repo) continue;
      await store.saveRepo(repo);
      const stored = (await store.getRepo(repo.slug))!;
      for (const c of cases) {
        const { engine, hits } = await store.search(stored, c.q, 3);
        expect(engine).toBe("postgres-hybrid");
        if (!c.expect.length) continue;
        n++;
        if (hits.some((h) => c.expect.includes(h.chunk.path))) ok++;
      }
      const a = await groundedAnswer(stored, cases[0].q, (q, k) => store.search(stored, q, k));
      for (const cite of a.citations) expect(stored.files.some((f) => f.path === cite.path)).toBe(true);
    }
    console.log(`postgres hit@3 ${ok}/${n}`);
    expect(ok / n).toBeGreaterThanOrEqual(0.85);
  }, 60_000);
});
