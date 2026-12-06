// Milestone 4: retrieval quality (eval set) and the citation checks in grounded Q&A.
import { existsSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { QA_SET, VAGUE_SET } from "@/lib/eval/qa-set";
import { setProvider, type ModelProvider } from "@/lib/model";
import { groundedAnswer, type SearchFn } from "@/lib/model/enrich";
import { SAMPLES } from "@/lib/samples";
import { pantry } from "@/lib/samples/pantry";
import { NO_EVIDENCE_SCORE, ask, hybridRetrieve, retrieve, stem, tokenize } from "@/lib/search";
import type { Repo } from "@/lib/types";

afterEach(() => setProvider(null));

describe("code-aware tokens", () => {
  it("splits camelCase, PascalCase and snake_case and keeps the whole identifier", () => {
    expect(tokenize("getUserById")).toEqual(expect.arrayContaining(["getuserbyid", "get", "user"]));
    expect(tokenize("HTTPServer")).toEqual(expect.arrayContaining(["httpserver", "http", "server"]));
    expect(tokenize("max_age")).toEqual(expect.arrayContaining(["max_age", "max", "age"]));
  });
  it("stems plurals and verb forms to the same term", () => {
    expect(stem("retries")).toBe(stem("retry"));
    expect(stem("headers")).toBe("header");
    expect(stem("class")).toBe("class");
  });
});

function load(slug: string): Repo | null {
  const s = SAMPLES.find((r) => r.slug === slug);
  if (s) return s;
  const f = `.data/repos/${slug}.json`;
  return existsSync(f) ? (JSON.parse(readFileSync(f, "utf8")) as Repo) : null;
}

describe("eval set", () => {
  const rows = Object.entries(QA_SET).flatMap(([slug, cases]) => {
    const repo = load(slug);
    return repo ? cases.map((c) => ({ repo, ...c })) : [];
  });

  it("finds an expected file in the top 3 for at least 85% of questions", () => {
    const answerable = rows.filter((r) => r.expect.length);
    const hits = answerable.filter((r) => retrieve(r.repo, r.q, 3).some((h) => r.expect.includes(h.chunk.path)));
    expect(hits.length / answerable.length).toBeGreaterThanOrEqual(0.85);
  });

  it("says 'no evidence' for questions the repo cannot answer", () => {
    for (const r of rows.filter((x) => !x.expect.length)) {
      const top = retrieve(r.repo, r.q, 1)[0];
      expect(!top || top.score < NO_EVIDENCE_SCORE).toBe(true);
      expect(ask(r.repo, r.q).source).toBe("none");
      const hy = hybridRetrieve(r.repo, r.q, 1)[0];
      expect(!hy || hy.score < NO_EVIDENCE_SCORE).toBe(true);
    }
  });

  it("hybrid search keeps specific questions at 85%+ and beats BM25 on vague wording", () => {
    const hit = (set: typeof QA_SET, fn: (repo: Repo, q: string) => { chunk: { path: string } }[]) => {
      const cases = Object.entries(set).flatMap(([slug, cs]) => {
        const repo = load(slug);
        return repo ? cs.filter((c) => c.expect.length).map((c) => ({ repo, ...c })) : [];
      });
      return { n: cases.length, ok: cases.filter((c) => fn(c.repo, c.q).some((h) => c.expect.includes(h.chunk.path))).length };
    };
    const bm25 = (r: Repo, q: string) => retrieve(r, q, 3);
    const hybrid = (r: Repo, q: string) => hybridRetrieve(r, q, 3);
    const spec = hit(QA_SET, hybrid);
    expect(spec.ok / spec.n).toBeGreaterThanOrEqual(0.85);
    expect(hit(VAGUE_SET, hybrid).ok).toBeGreaterThan(hit(VAGUE_SET, bm25).ok);
  });
});

const repo = { ...pantry, source: "github" as const };

function model(cite: (ids: string[]) => { excerpt: string; start_line: number; end_line: number }[]): ModelProvider {
  return {
    name: "fake",
    model: "fake-model",
    async writeGuide() {
      return { summary: "", modules: [], readingPath: [], unknowns: [] };
    },
    async answer(i) {
      return { answer: "x", citations: cite(i.excerpts.map((e) => e.id)), confidence: "high", missing_evidence: [] };
    },
  };
}

describe("grounded answers check every citation", () => {
  it("uses the store's search and records the engine", async () => {
    setProvider(model((ids) => [{ excerpt: ids[0], start_line: 1, end_line: 3 }]));
    const search: SearchFn = async (q, k) => ({ engine: "postgres-fts", hits: retrieve(repo, q, k) });
    const a = await groundedAnswer(repo, "how is the api key checked", search);
    expect(a.retrieval?.engine).toBe("postgres-fts");
    expect(a.retrieval?.kept).toBe(1);
  });

  it("drops chunks whose text no longer matches the file", async () => {
    setProvider(model(() => []));
    const real = retrieve(repo, "how is the api key checked", 8);
    const stale = real.map((h, i) => (i === 0 ? { ...h, chunk: { ...h.chunk, text: h.chunk.text + "\nedited" } } : h));
    let seen: string[] = [];
    setProvider({
      ...model(() => []),
      async answer(i) {
        seen = i.excerpts.map((e) => `${e.path}:${e.start}`);
        return { answer: "x", citations: [], confidence: "low", missing_evidence: [] };
      },
    });
    await groundedAnswer(repo, "how is the api key checked", async () => ({ engine: "postgres-fts", hits: stale }));
    expect(seen).not.toContain(`${real[0].chunk.path}:${real[0].chunk.start}`);
    expect(seen).toHaveLength(real.length - 1);
  });

  it("removes citations that fall outside their excerpt", async () => {
    setProvider(model((ids) => [{ excerpt: ids[0], start_line: 5000, end_line: 5005 }, { excerpt: "E42", start_line: 1, end_line: 1 }]));
    const a = await groundedAnswer(repo, "how is the api key checked");
    expect(a.citations).toHaveLength(0);
    expect(a.retrieval?.removed).toBe(2);
    expect(a.confidence).toBe("low");
  });

  it("without a model, returns checked excerpts as citations", async () => {
    setProvider(null);
    const a = await groundedAnswer(repo, "which sql query finds items that expire soon");
    expect(a.source).toBe("retrieval");
    expect(a.citations.length).toBeGreaterThan(0);
    expect(a.retrieval?.engine).toBe("hybrid");
  });
});
