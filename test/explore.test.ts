import { describe, expect, it } from "vitest";
import { mapSearch, queryFromParams, searchPath, searchString, toParams } from "@/lib/explore";

describe("explore search strings", () => {
  it("builds a repo search with only known qualifiers", () => {
    expect(searchString({ mode: "repos", q: "markdown parser", language: "go", topic: "CLI", minStars: 100 })).toBe(
      "markdown parser language:Go topic:cli good-first-issues:>2 stars:>=100 archived:false is:public",
    );
  });
  it("drops unknown languages and strips qualifier syntax from user text", () => {
    const s = searchString({ mode: "issues", q: 'x user:evil "quoted" repo:a/b', language: "Klingon", label: "help-wanted" });
    expect(s).not.toMatch(/Klingon|user:|repo:|"quoted"/);
    expect(s).toContain('label:"help wanted"');
    expect(s).toContain("no:assignee");
  });
  it("maps sorts and pages to the API path", () => {
    expect(searchPath({ mode: "repos", sort: "help", page: 3 })).toMatch(/\/search\/repositories\?q=.*&sort=help-wanted-issues&order=desc&per_page=24&page=3$/);
    expect(searchPath({ mode: "issues", sort: "updated", page: 99 })).toMatch(/sort=updated.*page=10$/);
  });
  it("round-trips through URL params", () => {
    const x = { mode: "issues" as const, q: "docs", language: "Rust", label: "help-wanted" as const, sort: "updated" as const, minStars: 5, page: 2 };
    expect(queryFromParams(new URLSearchParams(toParams(x)))).toMatchObject(x);
  });
});

describe("mapSearch", () => {
  it("maps issues to their repo and skips pull requests", () => {
    const r = mapSearch(
      { mode: "issues" },
      {
        total_count: 2,
        items: [
          { number: 7, title: "Fix typo", html_url: "u", repository_url: "https://api.github.com/repos/acme/widget", labels: [{ name: "good first issue" }], comments: 1, created_at: "", updated_at: "" },
          { number: 8, title: "PR", html_url: "u2", repository_url: "https://api.github.com/repos/acme/widget", labels: [], comments: 0, created_at: "", updated_at: "", pull_request: {} },
        ],
      },
    );
    expect(r.issues).toEqual([expect.objectContaining({ owner: "acme", name: "widget", number: 7, labels: ["good first issue"] })]);
    expect(r.webUrl).toContain("type=issues");
  });
});

describe("explore snapshot (static preview)", () => {
  it("filters saved real GitHub results like a live search", async () => {
    const { readFileSync } = await import("node:fs");
    const { searchSnapshot } = await import("@/lib/explore");
    const snap = JSON.parse(readFileSync("data/explore-snapshot.json", "utf8"));
    const go = searchSnapshot({ mode: "repos", language: "Go", sort: "stars" }, snap);
    expect(go.repos.length).toBeGreaterThan(0);
    expect(go.repos.every((r) => r.language === "Go")).toBe(true);
    expect(go.repos.map((r) => r.stars)).toEqual([...go.repos.map((r) => r.stars)].sort((a, b) => b - a));
    expect(go.snapshotAt).toBe(snap.fetchedAt);
    const issues = searchSnapshot({ mode: "issues", label: "good-first" }, snap);
    expect(issues.issues.length).toBeGreaterThan(0);
    expect(issues.issues.every((i) => i.url.startsWith("https://github.com/"))).toBe(true);
    expect(searchSnapshot({ mode: "repos", page: 2 }, snap).repos).toEqual([]);
  });
});
