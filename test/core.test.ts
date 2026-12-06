import { describe, expect, it } from "vitest";
import { parseGitHubUrl } from "@/lib/github";
import { isValidCitation, resolveCite } from "@/lib/cite";
import { ask, chunkRepo } from "@/lib/search";
import { SAMPLES } from "@/lib/samples";

describe("parseGitHubUrl", () => {
  it.each([
    ["https://github.com/vercel/next.js", "vercel", "next.js"],
    ["github.com/vercel/next.js/tree/canary/docs", "vercel", "next.js"],
    ["git@github.com:owner/repo.git", "owner", "repo"],
    ["owner/repo", "owner", "repo"],
    ["https://www.github.com/a-b/c_d.git", "a-b", "c_d"],
  ])("accepts %s", (input, owner, name) => {
    expect(parseGitHubUrl(input)).toEqual({ ok: true, owner, name });
  });

  it.each(["", "https://gitlab.com/a/b", "https://github.com/onlyowner", "ftp://github.com/a/b", "https://github.com/-bad/x", "https://evil.com/github.com/a/b"])(
    "rejects %s",
    (input) => {
      expect(parseGitHubUrl(input).ok).toBe(false);
    },
  );
});

describe.each(SAMPLES.map((r) => [r.slug, r] as const))("sample %s", (_slug, repo) => {
  const paths = new Set(repo.files.map((f) => f.path));

  it("every setup step, entry point and answer cites real lines", () => {
    const refs = [...repo.setup.map((s) => s.cite), ...repo.entryPoints.map((e) => e.cite), ...repo.answers.flatMap((a) => a.cites)];
    for (const ref of refs) expect(isValidCitation(repo, resolveCite(repo, ref))).toBe(true);
  });

  it("reading path and modules only link to files in the analyzed revision", () => {
    for (const s of repo.readingPath) expect(paths.has(s.path)).toBe(true);
    for (const m of repo.modules) for (const p of m.paths) expect(paths.has(p)).toBe(true);
    const ids = new Set(repo.modules.map((m) => m.id));
    for (const m of repo.modules) for (const d of m.dependsOn) expect(ids.has(d)).toBe(true);
  });

  it("chunks keep exact line ranges", () => {
    for (const c of chunkRepo(repo)) expect(isValidCitation(repo, c)).toBe(true);
  });

  it("suggested questions get a grounded answer", () => {
    for (const q of repo.suggestedQuestions) {
      const a = ask(repo, q);
      expect(a.source).toBe("guide");
      expect(a.citations.length).toBeGreaterThan(0);
    }
  });

  it("reports missing evidence instead of guessing", () => {
    const a = ask(repo, "kubernetes helm chart ingress");
    expect(a.confidence).toBe("none");
    expect(a.citations).toEqual([]);
  });
});
