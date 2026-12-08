// "Where can I help?" — contribution spots found in the code itself, each with a cited line,
// plus open GitHub issues mapped to the files they most likely touch.
// Pure and client-safe: runs on the server at import time and in the static preview.

import { fileLines } from "./cite";
import { isTestPath } from "./import/filter";
import { retrieve } from "./search";
import type { Citation, Repo, RepoFile } from "./types";

export type SpotKind = "todo" | "tests" | "docs" | "project";
export type Effort = "easy" | "medium";

export interface HelpSpot {
  kind: SpotKind;
  title: string;
  detail: string;
  effort: Effort;
  /** Exact lines; missing only for repo-level gaps (e.g. "no CONTRIBUTING file"). */
  cite?: Citation;
}

export interface Issue {
  number: number;
  title: string;
  url: string;
  labels: string[];
  comments: number;
  updatedAt: string;
  /** Files the issue most likely touches, from the same search Q&A uses. */
  files: Citation[];
}

const CODE_LANGS = new Set(["TypeScript", "JavaScript", "Python", "Go", "Rust", "Java", "Kotlin", "Ruby", "PHP", "C", "C++", "C#", "Swift"]);
const MARKER = /(?:\/\/|#|\/\*|\*|--|<!--)\s*(TODO|FIXME|HACK|XXX|BUG)\b[:(\s-]*(.*)$/;
const VENDORED = /(^|\/)(vendor|third_party|fixtures?|examples?|docs?|site)\//i;


function isSource(f: RepoFile) {
  return CODE_LANGS.has(f.language) && !isTestPath(f.path) && !VENDORED.test(f.path) && !/\.d\.ts$|\.config\.[cm]?[jt]s$/.test(f.path);
}

const stemOf = (p: string) =>
  p
    .split("/")
    .pop()!
    .replace(/\.[^.]+$/, "")
    .toLowerCase();

/** TODO / FIXME / HACK comments, with the comment text and its line. */
function todos(repo: Repo): HelpSpot[] {
  const out: HelpSpot[] = [];
  for (const f of repo.files) {
    if (VENDORED.test(f.path) || /\.(md|mdx|rst|txt|json|lock)$/i.test(f.path)) continue;
    const lines = fileLines(f.content);
    lines.forEach((l, i) => {
      const m = l.match(MARKER);
      if (!m) return;
      const text = m[2].replace(/\*\/\s*$|-->\s*$/, "").trim();
      if (text.length < 4) return;
      out.push({
        kind: "todo",
        title: text.length > 110 ? `${text.slice(0, 107)}…` : text,
        detail: `${m[1]} left in the code${isTestPath(f.path) ? " (in a test)" : ""}.`,
        effort: m[1] === "TODO" && lines.length < 400 ? "easy" : "medium",
        cite: { path: f.path, start: i + 1, end: Math.min(lines.length, i + 1) },
      });
    });
  }
  return out.slice(0, 40);
}

/** Source files no test mentions: by file name stem, in test paths or test file contents. */
function untested(repo: Repo): HelpSpot[] {
  const tests = repo.files.filter((f) => isTestPath(f.path));
  if (!tests.length) return [];
  const testText = tests.map((t) => `${t.path}\n${t.content}`.toLowerCase()).join("\n");
  const out: HelpSpot[] = [];
  for (const f of repo.files) {
    if (!isSource(f)) continue;
    const stem = stemOf(f.path);
    if (["index", "main", "mod", "lib", "__init__", "types", "constants", "version"].includes(stem) || stem.length < 3) continue;
    const n = fileLines(f.content).length;
    if (n < 15) continue;
    if (testText.includes(stem)) continue;
    out.push({
      kind: "tests",
      title: `Add tests for ${f.path}`,
      detail: `${n} lines, and no test file mentions "${stem}".`,
      effort: n < 150 ? "easy" : "medium",
      cite: { path: f.path, start: 1, end: Math.min(n, 12) },
    });
  }
  return out.sort((a, b) => a.cite!.end - b.cite!.end || a.title.localeCompare(b.title)).slice(0, 12);
}

const PUBLIC_FN: [RegExp, (lang: string) => boolean][] = [
  [/^export\s+(?:default\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/, (l) => l === "TypeScript" || l === "JavaScript"],
  [/^func\s+(?:\([^)]*\)\s*)?([A-Z]\w*)/, (l) => l === "Go"],
  [/^def\s+([a-zA-Z]\w*)\s*\(/, (l) => l === "Python"],
  [/^pub\s+(?:async\s+)?fn\s+(\w+)/, (l) => l === "Rust"],
];

function documented(lines: string[], i: number, lang: string): boolean {
  if (lang === "Python") return /^\s*("""|''')/.test(lines[i + 1] ?? "") || /^\s*("""|''')/.test(lines[i + 2] ?? "");
  const prev = (lines[i - 1] ?? "").trim();
  return /^(\/\/|\/\*|\*|#\[doc|\/\/\/|@)/.test(prev) || prev.endsWith("*/");
}

/** Public functions without a doc comment, grouped per file. */
function missingDocs(repo: Repo): HelpSpot[] {
  const out: HelpSpot[] = [];
  for (const f of repo.files) {
    if (!isSource(f)) continue;
    const rules = PUBLIC_FN.filter(([, ok]) => ok(f.language));
    if (!rules.length) continue;
    const lines = fileLines(f.content);
    const missing: { name: string; line: number }[] = [];
    lines.forEach((l, i) => {
      for (const [re] of rules) {
        const m = l.match(re);
        if (m && !documented(lines, i, f.language)) missing.push({ name: m[1], line: i + 1 });
      }
    });
    if (!missing.length) continue;
    const names = missing.slice(0, 3).map((m) => `\`${m.name}\``).join(", ");
    out.push({
      kind: "docs",
      title: `Document ${missing.length} public function${missing.length > 1 ? "s" : ""} in ${f.path}`,
      detail: `No doc comment on ${names}${missing.length > 3 ? " and more" : ""}.`,
      effort: "easy",
      cite: { path: f.path, start: missing[0].line, end: missing[0].line },
    });
  }
  return out.sort((a, b) => b.title.localeCompare(a.title, undefined, { numeric: true })).slice(0, 10);
}

function projectGaps(repo: Repo): HelpSpot[] {
  const has = (re: RegExp) => repo.files.some((f) => re.test(f.path));
  const out: HelpSpot[] = [];
  if (!has(/(^|\/)contributing(\.md|\.rst|\.txt)?$/i))
    out.push({ kind: "project", title: "Add a CONTRIBUTING guide", detail: "No CONTRIBUTING file was found, so new contributors have no setup or PR checklist.", effort: "easy" });
  if (!repo.files.some((f) => isTestPath(f.path)))
    out.push({ kind: "project", title: "Set up a test suite", detail: "No test files were found in the indexed files.", effort: "medium" });
  if (!has(/^\.github\/workflows\//))
    out.push({ kind: "project", title: "Add continuous integration", detail: "No GitHub Actions workflow was found.", effort: "medium" });
  return out;
}

/** Every contribution spot found in the code. Each code-level spot cites a line that exists. */
export function findHelpSpots(repo: Repo): HelpSpot[] {
  return [...todos(repo), ...untested(repo), ...missingDocs(repo), ...projectGaps(repo)];
}

const HELP_LABEL = /good.?first|first.?timers?|help.?wanted|beginner|easy|starter|up.?for.?grabs|contributions? welcome/i;

export interface RawIssue {
  number: number;
  title: string;
  body?: string | null;
  html_url: string;
  comments?: number;
  updated_at: string;
  labels: (string | { name?: string })[];
  pull_request?: unknown;
}

/** Keep open issues with a "good first issue" / "help wanted"-style label and map each to likely files. */
export function mapIssues(repo: Repo, raw: RawIssue[]): Issue[] {
  return raw
    .filter((i) => !i.pull_request)
    .map((i) => ({ ...i, labelNames: i.labels.map((l) => (typeof l === "string" ? l : (l.name ?? ""))).filter(Boolean) }))
    .filter((i) => i.labelNames.some((l) => HELP_LABEL.test(l)))
    .map((i) => {
      const q = `${i.title}\n${(i.body ?? "").slice(0, 600)}`;
      const seen = new Set<string>();
      const files = retrieve(repo, q, 6)
        .filter((h) => !seen.has(h.chunk.path) && seen.add(h.chunk.path))
        .slice(0, 3)
        .map((h) => ({ path: h.chunk.path, start: h.chunk.start, end: h.chunk.end }));
      return {
        number: i.number,
        title: i.title,
        url: i.html_url,
        labels: i.labelNames,
        comments: i.comments ?? 0,
        updatedAt: i.updated_at,
        files,
      };
    });
}

/**
 * Up to 3 starter issues for this reader: issues touching files they have read rank first,
 * then files on the reading path, then "good first issue" labels; fewer comments break ties.
 */
export function pickIssues(issues: Issue[], read: Set<string>, readingPath: string[]): { issue: Issue; why: string }[] {
  const onPath = new Set(readingPath);
  return issues
    .map((issue) => {
      // README matches almost every issue, so it says nothing about fit.
      const paths = [...new Set(issue.files.map((f) => f.path))].filter((p) => !/(^|\/)readme/i.test(p));
      const seen = paths.filter((p) => read.has(p));
      const path = paths.filter((p) => onPath.has(p) && !read.has(p));
      const first = issue.labels.some((l) => /good.?first/i.test(l));
      const score = seen.length * 3 + path.length + (first ? 0.5 : 0) - Math.min(issue.comments, 20) / 100;
      const why = seen.length
        ? `Touches ${seen[0].split("/").pop()}, which you've read`
        : path.length
          ? `Touches ${path[0].split("/").pop()}, on your reading path`
          : "Labelled good first issue";
      return { issue, why, score, ok: seen.length + path.length > 0 || first };
    })
    .filter((x) => x.ok)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map(({ issue, why }) => ({ issue, why }));
}

/** GitHub's own issue search for help-wanted issues, for when the API can't be reached. */
export function issuesSearchUrl(repo: { owner: string; name: string }) {
  return `https://github.com/${repo.owner}/${repo.name}/issues?q=${encodeURIComponent('is:issue is:open label:"good first issue","help wanted"')}`;
}
