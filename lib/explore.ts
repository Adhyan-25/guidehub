// Explore real public GitHub repositories and newcomer issues (GitHub Search API).
// Client-safe: the server route uses it, and the static preview calls GitHub directly from the browser.

export type ExploreMode = "repos" | "issues";
export type ExploreSort = "best" | "stars" | "updated" | "help";

export interface ExploreQuery {
  mode: ExploreMode;
  /** Free text: words to match in name, description or README (repos) or title/body (issues). */
  q?: string;
  language?: string;
  /** Several languages (GitHub ORs repeated language: qualifiers). Used by "Issues for you". */
  languages?: string[];
  topic?: string;
  /** "good-first" = good first issue label, "help-wanted" = help wanted label. */
  label?: "good-first" | "help-wanted";
  minStars?: number;
  sort?: ExploreSort;
  page?: number;
}

export interface ExploreRepo {
  owner: string;
  name: string;
  description: string;
  language: string;
  stars: number;
  forks: number;
  openIssues: number;
  topics: string[];
  pushedAt: string;
  url: string;
}

export interface ExploreIssue {
  owner: string;
  name: string;
  number: number;
  title: string;
  url: string;
  labels: string[];
  comments: number;
  createdAt: string;
  updatedAt: string;
}

export interface ExploreResult {
  mode: ExploreMode;
  total: number;
  repos: ExploreRepo[];
  issues: ExploreIssue[];
  /** The same search on github.com, for "see more" and offline fallback. */
  webUrl: string;
  /** Set when results come from a saved copy of GitHub search (the static preview can't call GitHub). */
  snapshotAt?: string;
}

/** A dated copy of real GitHub search responses (data/explore-snapshot.json). */
export interface ExploreSnapshot {
  fetchedAt: string;
  repos: { total_count: number; items: unknown[] };
  issues: { total_count: number; items: unknown[] };
}

/** Apply the same filters to a saved snapshot, in the browser. Only page 1 exists. */
export function searchSnapshot(x: ExploreQuery, snap: ExploreSnapshot): ExploreResult {
  const all = mapSearch(x, x.mode === "repos" ? snap.repos : snap.issues);
  const q = (x.q ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const has = (text: string) => q.every((w) => text.toLowerCase().includes(w));
  const page = (x.page ?? 1) > 1;
  if (x.mode === "repos") {
    let repos = all.repos.filter(
      (r) =>
        has(`${r.owner}/${r.name} ${r.description} ${r.topics.join(" ")}`) &&
        (!x.language || r.language === x.language) &&
        (!x.topic || r.topics.some((t) => t.includes(x.topic!))) &&
        r.stars >= (x.minStars ?? 0),
    );
    if (x.sort === "stars") repos = [...repos].sort((a, b) => b.stars - a.stars);
    if (x.sort === "updated") repos = [...repos].sort((a, b) => b.pushedAt.localeCompare(a.pushedAt));
    if (x.sort === "help") repos = [...repos].sort((a, b) => b.openIssues - a.openIssues);
    return { ...all, repos: page ? [] : repos, total: repos.length, snapshotAt: snap.fetchedAt };
  }
  const want = x.label === "help-wanted" ? "help wanted" : "good first issue";
  let issues = all.issues.filter((i) => has(`${i.owner}/${i.name} ${i.title} ${i.labels.join(" ")}`) && i.labels.some((l) => l.toLowerCase() === want));
  if (x.sort === "updated") issues = [...issues].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return { ...all, issues: page ? [] : issues, total: issues.length, snapshotAt: snap.fetchedAt };
}

export const LANGUAGES = ["JavaScript", "TypeScript", "Python", "Go", "Rust", "Java", "C++", "C#", "Ruby", "PHP", "Kotlin", "Swift"];
export const TOPICS = ["cli", "web", "react", "machine-learning", "devtools", "api", "database", "documentation", "game", "security"];

const clean = (s: string) => s.replace(/[^\p{L}\p{N}\s.+#_-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 80);
const term = (s: string) => (/\s/.test(s) ? `"${s}"` : s);

/** GitHub search syntax for a query. Only known qualifiers are built; user text is sanitized. */
export function searchString(x: ExploreQuery): string {
  const parts: string[] = [];
  const text = clean(x.q ?? "");
  if (text) parts.push(text);
  const wanted = [...(x.languages ?? []), ...(x.language ? [x.language] : [])].map((w) => w.toLowerCase());
  for (const lang of LANGUAGES.filter((l) => wanted.includes(l.toLowerCase()))) parts.push(`language:${term(lang)}`);
  const topic = clean(x.topic ?? "").toLowerCase().replace(/\s+/g, "-");
  if (topic) parts.push(`topic:${topic}`);
  const label = x.label ?? "good-first";
  if (x.mode === "repos") {
    parts.push(label === "help-wanted" ? "help-wanted-issues:>2" : "good-first-issues:>2");
    parts.push(`stars:>=${Math.max(0, Math.min(100_000, Math.round(x.minStars ?? 50)))}`);
    parts.push("archived:false", "is:public");
  } else {
    parts.push(label === "help-wanted" ? 'label:"help wanted"' : 'label:"good first issue"');
    parts.push("is:issue", "is:open", "no:assignee", "archived:false");
  }
  return parts.join(" ");
}

/** Path + query for api.github.com. */
export function searchPath(x: ExploreQuery): string {
  const q = encodeURIComponent(searchString(x));
  const page = Math.max(1, Math.min(10, Math.round(x.page ?? 1)));
  const sort = x.sort ?? "best";
  if (x.mode === "repos") {
    const s = sort === "stars" ? "&sort=stars" : sort === "updated" ? "&sort=updated" : sort === "help" ? "&sort=help-wanted-issues" : "";
    return `/search/repositories?q=${q}${s}&order=desc&per_page=24&page=${page}`;
  }
  const s = sort === "best" ? "" : sort === "stars" ? "&sort=reactions" : "&sort=updated";
  return `/search/issues?q=${q}${s}&order=desc&per_page=30&page=${page}`;
}

export function webSearchUrl(x: ExploreQuery): string {
  return `https://github.com/search?q=${encodeURIComponent(searchString(x))}&type=${x.mode === "repos" ? "repositories" : "issues"}`;
}

interface RawRepo {
  name: string;
  owner: { login: string };
  description: string | null;
  language: string | null;
  stargazers_count: number;
  forks_count: number;
  open_issues_count: number;
  topics?: string[];
  pushed_at: string;
  html_url: string;
  private?: boolean;
  fork?: boolean;
}
interface RawIssue {
  number: number;
  title: string;
  html_url: string;
  repository_url: string;
  labels: (string | { name?: string })[];
  comments: number;
  created_at: string;
  updated_at: string;
  pull_request?: unknown;
}

export function mapSearch(x: ExploreQuery, raw: { total_count?: number; items?: unknown[] }): ExploreResult {
  const items = Array.isArray(raw.items) ? raw.items : [];
  const res: ExploreResult = { mode: x.mode, total: raw.total_count ?? items.length, repos: [], issues: [], webUrl: webSearchUrl(x) };
  if (x.mode === "repos") {
    res.repos = (items as RawRepo[])
      .filter((r) => !r.private)
      .map((r) => ({
        owner: r.owner.login,
        name: r.name,
        description: r.description ?? "",
        language: r.language ?? "",
        stars: r.stargazers_count,
        forks: r.forks_count,
        openIssues: r.open_issues_count,
        topics: (r.topics ?? []).slice(0, 5),
        pushedAt: r.pushed_at,
        url: r.html_url,
      }));
  } else {
    res.issues = (items as RawIssue[])
      .filter((i) => !i.pull_request)
      .map((i) => {
        const [owner, name] = i.repository_url.split("/repos/")[1]?.split("/") ?? ["", ""];
        return {
          owner,
          name,
          number: i.number,
          title: i.title,
          url: i.html_url,
          labels: i.labels.map((l) => (typeof l === "string" ? l : (l.name ?? ""))).filter(Boolean).slice(0, 5),
          comments: i.comments,
          createdAt: i.created_at,
          updatedAt: i.updated_at,
        };
      })
      .filter((i) => i.owner && i.name);
  }
  return res;
}

/** Parse ?mode=…&language=… into a query, ignoring anything unknown. */
export function queryFromParams(p: URLSearchParams): ExploreQuery {
  const mode = p.get("mode") === "issues" ? "issues" : "repos";
  const sort = (["best", "stars", "updated", "help"] as const).find((s) => s === p.get("sort")) ?? "best";
  return {
    mode,
    q: p.get("q") ?? undefined,
    language: p.get("language") ?? undefined,
    topic: p.get("topic") ?? undefined,
    label: p.get("label") === "help-wanted" ? "help-wanted" : "good-first",
    minStars: p.has("minStars") ? Number(p.get("minStars")) || 0 : undefined,
    sort,
    page: Number(p.get("page")) || 1,
  };
}

export function toParams(x: ExploreQuery): string {
  const p = new URLSearchParams();
  p.set("mode", x.mode);
  if (x.q) p.set("q", x.q);
  if (x.language) p.set("language", x.language);
  if (x.topic) p.set("topic", x.topic);
  if (x.label) p.set("label", x.label);
  if (x.minStars !== undefined) p.set("minStars", String(x.minStars));
  if (x.sort) p.set("sort", x.sort);
  if (x.page && x.page > 1) p.set("page", String(x.page));
  return p.toString();
}
