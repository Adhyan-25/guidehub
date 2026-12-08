import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isValidCitation } from "@/lib/cite";
import { findHelpSpots, mapIssues, pickIssues, type Issue, type RawIssue } from "@/lib/contribute";
import { SAMPLES } from "@/lib/samples";
import { pantry } from "@/lib/samples/pantry";
import type { Repo } from "@/lib/types";

const dir = ".data/repos";
const stored = existsSync(dir) ? readdirSync(dir).map((f) => JSON.parse(readFileSync(`${dir}/${f}`, "utf8")) as Repo) : [];

function fake(files: Record<string, string>): Repo {
  return {
    ...pantry,
    files: Object.entries(files).map(([path, content]) => ({
      path,
      content,
      language: path.endsWith(".py") ? "Python" : path.endsWith(".go") ? "Go" : "TypeScript",
      purpose: "",
      symbols: [],
    })),
  };
}

describe("help spots", () => {
  it.each([...SAMPLES, ...stored].map((r) => [r.slug, r] as const))("%s: every spot cites real lines", (_s, repo) => {
    for (const s of findHelpSpots(repo)) if (s.cite) expect(isValidCitation(repo, s.cite)).toBe(true);
  });

  it("finds TODO/FIXME comments with their line", () => {
    const r = fake({ "src/a.ts": "const x = 1;\n// TODO: handle empty input\n/* FIXME retry on 503 */\nconst todo = 'TODO in a string';" });
    const t = findHelpSpots(r).filter((s) => s.kind === "todo");
    expect(t.map((s) => [s.title, s.cite!.start])).toEqual([
      ["handle empty input", 2],
      ["retry on 503", 3],
    ]);
  });

  it("flags source files no test mentions, and not the tested ones", () => {
    const body = Array.from({ length: 20 }, (_, i) => `export const v${i} = ${i};`).join("\n");
    const r = fake({ "src/parser.ts": body, "src/render.ts": body, "test/parser.test.ts": "import { v1 } from '../src/parser';" });
    const t = findHelpSpots(r).filter((s) => s.kind === "tests").map((s) => s.cite!.path);
    expect(t).toEqual(["src/render.ts"]);
  });

  it("flags public functions without doc comments", () => {
    const r = fake({ "src/api.ts": "/** Documented. */\nexport function ok() {}\nexport function bare() {}\nfunction priv() {}" });
    const d = findHelpSpots(r).find((s) => s.kind === "docs")!;
    expect(d.title).toMatch(/1 public function/);
    expect(d.cite!.start).toBe(3);
  });
});

describe("issues", () => {
  const raw: RawIssue[] = [
    { number: 1, title: "Expiry digest should send email", body: "The digest job only logs", html_url: "u1", updated_at: "", labels: [{ name: "good first issue" }] },
    { number: 2, title: "Crash on start", html_url: "u2", updated_at: "", labels: [{ name: "bug" }] },
    { number: 3, title: "PR", html_url: "u3", updated_at: "", labels: ["help wanted"], pull_request: {} },
    { number: 4, title: "Docs for config", html_url: "u4", updated_at: "", labels: ["Help Wanted"] },
  ];
  it("keeps only newcomer-labelled issues (not PRs) and maps them to real files", () => {
    const out = mapIssues(pantry, raw);
    expect(out.map((i) => i.number)).toEqual([1, 4]);
    expect(out[0].files[0].path).toBe("src/jobs/expiryDigest.ts");
    for (const i of out) for (const c of i.files) expect(isValidCitation(pantry, c)).toBe(true);
  });
});

describe("pickIssues", () => {
  const issue = (number: number, paths: string[], labels: string[] = [], comments = 0): Issue => ({
    number, title: `#${number}`, url: `https://github.com/a/b/issues/${number}`, labels, comments, updatedAt: "",
    files: paths.map((path) => ({ path, start: 1, end: 2 })),
  });
  it("ranks read files first, then the reading path, then good-first labels, and keeps 3", () => {
    const picks = pickIssues(
      [issue(1, ["x/other.ts"]), issue(2, ["src/b.ts"]), issue(3, ["src/a.ts"]), issue(4, [], ["good first issue"]), issue(5, ["src/b.ts"], [], 9)],
      new Set(["src/a.ts"]),
      ["src/b.ts"],
    );
    expect(picks.map((p) => p.issue.number)).toEqual([3, 2, 5]);
    expect(picks[0].why).toMatch(/a\.ts, which you've read/);
    expect(pickIssues([issue(1, ["x/other.ts"])], new Set(), [])).toEqual([]);
  });
});
