// Sign-in helpers, contributor profile and the import graph.
import { describe, expect, it } from "vitest";
import { safeNext, seal, unseal } from "@/lib/auth";
import { importEdges } from "@/lib/import/analyze";
import { cleanProfile, topLanguages } from "@/lib/profile";

describe("auth helpers", () => {
  it("seals tokens so the stored value is not the token, and rejects tampering", () => {
    process.env.SESSION_SECRET = "x".repeat(40);
    const s = seal("gho_secret_token");
    expect(s).not.toContain("gho_secret_token");
    expect(unseal(s)).toBe("gho_secret_token");
    const [iv, tag, body] = s.split(".");
    expect(unseal([iv, tag, body.slice(0, -2) + (body.endsWith("A") ? "BB" : "AA")].join("."))).toBeNull();
    process.env.SESSION_SECRET = "y".repeat(40);
    expect(unseal(s)).toBeNull();
  });
  it("only allows same-site relative redirects after login", () => {
    expect(safeNext("/#profile")).toBe("/#profile");
    expect(safeNext("//evil.com")).toBe("/");
    expect(safeNext("https://evil.com")).toBe("/");
    expect(safeNext("/\\evil.com")).toBe("/");
    expect(safeNext(null)).toBe("/");
  });
});

describe("profile", () => {
  it("keeps valid saved issues, drops bad ones and duplicates", () => {
    const p = cleanProfile({
      languages: ["Go", 5, "TypeScript"],
      saved: [
        { owner: "a", name: "b", number: 3, url: "https://github.com/a/b/issues/3", status: "pr" },
        { owner: "A", name: "B", number: 3, url: "https://github.com/a/b/issues/3" },
        { owner: "a", name: "b", number: 4, url: "javascript:alert(1)" },
        { owner: "a", name: "b", number: 5, url: "https://github.com/a/b/issues/5", status: "hacked" },
      ],
    });
    expect(p.languages).toEqual(["Go", "TypeScript"]);
    expect(p.saved.map((s) => [s.number, s.status])).toEqual([[3, "pr"], [5, "saved"]]);
  });

  it("keeps a valid name and avatar, drops bad ones", () => {
    expect(cleanProfile({ name: "  Ansy  ", avatar: 3 })).toMatchObject({ name: "Ansy", avatar: 3 });
    const bad = cleanProfile({ name: "   ", avatar: 99 });
    expect(bad.name).toBeUndefined();
    expect(bad.avatar).toBeUndefined();
    expect(cleanProfile({ avatar: 1.5 }).avatar).toBeUndefined();
  });
  it("suggests languages from a user's own repos, skipping forks", () => {
    const repos = [{ language: "Go" }, { language: "Go" }, { language: "Rust", fork: true }, { language: "TypeScript" }, { language: null }];
    expect(topLanguages(repos)).toEqual(["Go", "TypeScript"]);
  });
});

describe("import graph", () => {
  it("links files with the line of each import", () => {
    const files = [
      { path: "src/index.ts", language: "TypeScript", content: "// entry\nimport { a } from './util';\nexport * from \"./types\";\n" },
      { path: "src/util.ts", language: "TypeScript", content: "export const a = 1;\n" },
      { path: "src/types.ts", language: "TypeScript", content: "export type T = 1;\n" },
      { path: "pkg/app.py", language: "Python", content: "import os\nfrom pkg import helpers\n" },
      { path: "pkg/helpers.py", language: "Python", content: "x = 1\n" },
      { path: "pkg/__init__.py", language: "Python", content: "" },
      { path: "src/lib.rs", language: "Rust", content: "mod parse;\nuse crate::parse::run;\n" },
      { path: "src/parse.rs", language: "Rust", content: "pub fn run() {}\n" },
    ];
    const edges = importEdges(files);
    const has = (from: string, to: string, line: number) => edges.some((e) => e.from === from && e.to === to && e.line === line);
    expect(has("src/index.ts", "src/util.ts", 2)).toBe(true);
    expect(has("src/index.ts", "src/types.ts", 3)).toBe(true);
    expect(has("pkg/app.py", "pkg/helpers.py", 2)).toBe(true);
    expect(has("src/lib.rs", "src/parse.rs", 1)).toBe(true);
    expect(edges.every((e) => e.from !== e.to)).toBe(true);
  });
});

describe("reading streak", () => {
  it("counts consecutive days ending today or yesterday", async () => {
    const { readingStreak } = await import("@/lib/profile");
    const today = new Date(2026, 11, 8);
    expect(readingStreak(["2026-12-08", "2026-12-07", "2026-12-06", "2026-12-04"], today)).toBe(3);
    expect(readingStreak(["2026-12-07", "2026-12-06"], today)).toBe(2);
    expect(readingStreak(["2026-12-05"], today)).toBe(0);
    expect(readingStreak(["2026-12-01", "2026-11-30"], new Date(2026, 11, 1))).toBe(2);
  });
});
