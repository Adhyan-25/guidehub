import { afterEach, describe, expect, it } from "vitest";
import { setProvider, type AnswerOut, type GuideText, type ModelProvider } from "@/lib/model";
import { enrichGuide, groundedAnswer, guideExcerpts } from "@/lib/model/enrich";
import { pantry } from "@/lib/samples/pantry";
import { assertGrounded } from "./helpers";

const repo = { ...pantry, source: "github" as const };

function fake(guide: Partial<GuideText>, answer?: Partial<AnswerOut>): ModelProvider & { seen: string[] } {
  const seen: string[] = [];
  return {
    name: "fake",
    model: "fake-model",
    seen,
    async writeGuide(i) {
      seen.push(i.excerpts.map((e) => e.path).join(","));
      return { summary: "", modules: [], readingPath: [], unknowns: [], ...guide };
    },
    async answer(i) {
      seen.push(i.excerpts.map((e) => `${e.id}:${e.path}:${e.start}-${e.end}`).join(" "));
      return { answer: "x", citations: [], confidence: "high", missing_evidence: [], ...answer };
    },
  };
}

afterEach(() => setProvider(null));

describe("guideExcerpts", () => {
  it("starts with the README and only uses indexed files", () => {
    const ex = guideExcerpts(repo);
    expect(ex[0].path).toBe("README.md");
    expect(new Set(ex.map((e) => e.path)).size).toBe(ex.length);
    for (const e of ex) expect(repo.files.some((f) => f.path === e.path)).toBe(true);
  });
});

describe("enrichGuide", () => {
  it("returns the heuristic guide unchanged without a provider", async () => {
    setProvider(null);
    expect(await enrichGuide(repo)).toBe(repo);
  });

  it("merges model text only for known modules and files", async () => {
    setProvider(
      fake({
        summary: "Model summary.",
        modules: [{ id: "db", summary: "Owns Postgres." }, { id: "made-up", summary: "Ignore me." }],
        readingPath: [{ path: "src/app.ts", teaches: "Routes." }, { path: "nope.ts", teaches: "Ignore." }],
        unknowns: ["No deploy files."],
      }),
    );
    const out = await enrichGuide(repo);
    expect(out.summary).toBe("Model summary.");
    expect(out.modules.find((m) => m.id === "db")!.summary).toBe("Owns Postgres.");
    expect(out.modules.map((m) => m.id)).toEqual(repo.modules.map((m) => m.id));
    expect(out.readingPath.find((s) => s.path === "src/app.ts")!.teaches).toBe("Routes.");
    expect(out.readingPath.map((s) => s.path)).toEqual(repo.readingPath.map((s) => s.path));
    expect(out.unknowns[0]).toBe("No deploy files.");
    expect(out.generatedBy).toMatchObject({ provider: "fake", model: "fake-model" });
    assertGrounded(out);
  });
});

describe("groundedAnswer", () => {
  it("keeps citations inside retrieved excerpts, clamps lines, drops unknown ids", async () => {
    const p = fake({}, { citations: [{ excerpt: "E1", start_line: -5, end_line: 9999 }, { excerpt: "E99", start_line: 1, end_line: 2 }] });
    setProvider(p);
    const a = await groundedAnswer(repo, "how is the api key checked");
    expect(a.source).toBe("model");
    expect(a.citations).toHaveLength(1);
    const [id, path, range] = p.seen[0].split(" ")[0].split(":");
    expect(id).toBe("E1");
    expect(`${a.citations[0].path}`).toBe(path);
    expect(`${a.citations[0].start}-${a.citations[0].end}`).toBe(range);
    expect(a.missingEvidence.join(" ")).toMatch(/1 citation pointed outside/);
  });

  it("downgrades confidence when the model cites nothing", async () => {
    setProvider(fake({}, { citations: [], confidence: "high" }));
    const a = await groundedAnswer(repo, "how is the api key checked");
    expect(a.confidence).toBe("low");
  });

  it("does not call the model when nothing is retrieved", async () => {
    const p = fake({});
    setProvider(p);
    const a = await groundedAnswer(repo, "kubernetes helm ingress");
    expect(a.confidence).toBe("none");
    expect(p.seen).toHaveLength(0);
  });
});
