// Server-only GitHub access: repository metadata, head commit and tarball.
// Base URLs can be overridden for tests (GITHUB_API_URL, GITHUB_CODELOAD_URL).
// GITHUB_TOKEN is optional and raises the rate limit; it never reaches the client.

import { AsyncLocalStorage } from "node:async_hooks";

import { LIMITS } from "./filter";

export class ImportError extends Error {
  constructor(
    message: string,
    public code: "not_found" | "private" | "rate_limited" | "too_large" | "timeout" | "upstream" | "empty",
  ) {
    super(message);
  }
}

const api = () => process.env.GITHUB_API_URL ?? "https://api.github.com";
const codeload = () => process.env.GITHUB_CODELOAD_URL ?? "https://codeload.github.com";

// A signed-in user's token, set for the duration of their request (see withGitHubToken).
// Their calls then count against their own GitHub limit instead of the server's.
const tokenScope = new AsyncLocalStorage<string>();

export function withGitHubToken<T>(token: string | undefined | null, fn: () => Promise<T>): Promise<T> {
  return token ? tokenScope.run(token, fn) : fn();
}

function headers(): Record<string, string> {
  const h: Record<string, string> = { "User-Agent": "guidehub", Accept: "application/vnd.github+json" };
  const token = tokenScope.getStore() ?? process.env.GITHUB_TOKEN;
  if (token) h.Authorization = `Bearer ${token}`;
  return h;
}

async function getJson<T>(url: string, signal: AbortSignal): Promise<T> {
  const res = await fetch(url, { headers: headers(), signal });
  if (res.status === 404) throw new ImportError("Repository not found, or it is private.", "not_found");
  if (res.status === 403 || res.status === 429) {
    const left = res.headers.get("x-ratelimit-remaining");
    if (left === "0" || res.status === 429) {
      const reset = Number(res.headers.get("x-ratelimit-reset")) * 1000;
      const when = reset ? ` Try again after ${new Date(reset).toLocaleTimeString()}.` : "";
      throw new ImportError(`GitHub rate limit reached.${when} Setting GITHUB_TOKEN raises the limit.`, "rate_limited");
    }
    throw new ImportError("GitHub refused the request.", "upstream");
  }
  if (!res.ok) throw new ImportError(`GitHub answered ${res.status}.`, "upstream");
  return (await res.json()) as T;
}

export interface RepoMeta {
  owner: string;
  name: string;
  description: string;
  defaultBranch: string;
  commitSha: string;
  sizeKb: number;
}

export async function fetchMeta(owner: string, name: string, signal: AbortSignal): Promise<RepoMeta> {
  const r = await getJson<{
    private: boolean;
    description: string | null;
    default_branch: string;
    size: number;
    owner: { login: string };
    name: string;
  }>(`${api()}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`, signal);
  if (r.private) throw new ImportError("Only public repositories are supported.", "private");
  const c = await getJson<{ sha: string }>(
    `${api()}/repos/${encodeURIComponent(r.owner.login)}/${encodeURIComponent(r.name)}/commits/${encodeURIComponent(r.default_branch)}`,
    signal,
  );
  return {
    owner: r.owner.login,
    name: r.name,
    description: r.description ?? "",
    defaultBranch: r.default_branch,
    commitSha: c.sha,
    sizeKb: r.size,
  };
}

/** Every file path and size at the commit, without downloading anything (for repos too big for the tarball). */
export async function fetchTree(meta: RepoMeta, signal: AbortSignal): Promise<{ files: { path: string; size: number }[]; truncated: boolean }> {
  type Tree = { tree: { path: string; type: string; sha: string; size?: number }[]; truncated?: boolean };
  const base = `${api()}/repos/${encodeURIComponent(meta.owner)}/${encodeURIComponent(meta.name)}/git/trees/`;
  const get = (sha: string, recursive: boolean) => getJson<Tree>(`${base}${sha}${recursive ? "?recursive=1" : ""}`, signal);
  const blobs = (t: Tree, prefix: string) => t.tree.filter((e) => e.type === "blob").map((e) => ({ path: prefix + e.path, size: e.size ?? 0 }));

  const all = await get(meta.commitSha, true);
  if (!all.truncated) return { files: blobs(all, ""), truncated: false };
  // GitHub cuts one listing off at ~100k entries (often inside a huge docs folder): list each top-level folder on its own.
  const top = await get(meta.commitSha, false);
  const dirs = top.tree.filter((e) => e.type === "tree").slice(0, 40);
  const subs = await Promise.all(dirs.map((d) => get(d.sha, true)));
  return {
    files: [...blobs(top, ""), ...subs.flatMap((t, k) => blobs(t, `${dirs[k].path}/`))],
    truncated: subs.some((t) => t.truncated) || top.tree.filter((e) => e.type === "tree").length > dirs.length,
  };
}

/** Download the tarball for an exact commit, aborting past the byte cap. */
export async function fetchTarball(meta: RepoMeta, signal: AbortSignal, onBytes?: (n: number) => void): Promise<Buffer> {
  const url = `${codeload()}/${encodeURIComponent(meta.owner)}/${encodeURIComponent(meta.name)}/tar.gz/${meta.commitSha}`;
  const res = await fetch(url, { headers: { "User-Agent": "guidehub" }, signal });
  if (res.status === 404) throw new ImportError("The commit archive was not found.", "not_found");
  if (!res.ok || !res.body) throw new ImportError(`Archive download failed (${res.status}).`, "upstream");
  const chunks: Buffer[] = [];
  let total = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > LIMITS.maxTarballBytes) {
      await reader.cancel();
      throw new ImportError("The repository archive is larger than the import limit.", "too_large");
    }
    chunks.push(Buffer.from(value));
    onBytes?.(total);
  }
  return Buffer.concat(chunks);
}

// ---------- live data (Contribute, Overview, directory) ----------
// GitHub conditional requests: a 304 for an unchanged ETag does not count against the rate limit,
// so polling every minute stays cheap. Bodies are kept in memory per URL.

const gl = globalThis as unknown as { __guidehubEtags?: Map<string, { etag: string; body: unknown; at: number }> };
const etags = (gl.__guidehubEtags ??= new Map());
/** Answers younger than this are served from memory without asking GitHub at all. */
const FRESH_MS = 20_000;

export async function getLive<T>(path: string, signal: AbortSignal): Promise<T> {
  const url = `${api()}${path}`;
  const hit = etags.get(url);
  if (hit && Date.now() - hit.at < FRESH_MS) return hit.body as T;
  const h = headers();
  if (hit) h["If-None-Match"] = hit.etag;
  const res = await fetch(url, { headers: h, signal, cache: "no-store" });
  if (res.status === 304 && hit) {
    hit.at = Date.now();
    return hit.body as T;
  }
  if (!res.ok) {
    if (hit) return hit.body as T; // keep showing the last good answer
    if (res.status === 404) throw new ImportError("Repository not found, or it is private.", "not_found");
    if (res.status === 403 || res.status === 429) throw new ImportError("GitHub rate limit reached. Setting GITHUB_TOKEN raises the limit.", "rate_limited");
    throw new ImportError(`GitHub answered ${res.status}.`, "upstream");
  }
  const body = (await res.json()) as T;
  const etag = res.headers.get("etag");
  if (etag) etags.set(url, { etag, body, at: Date.now() });
  if (etags.size > 500) etags.delete(etags.keys().next().value!);
  return body;
}

export interface LiveRepo {
  stars: number;
  forks: number;
  watchers: number;
  /** GitHub counts open pull requests here too. */
  openIssues: number;
  pushedAt: string;
  defaultBranch: string;
  headSha: string;
  description: string;
  topics: string[];
}

export async function fetchLiveRepo(owner: string, name: string, signal: AbortSignal): Promise<LiveRepo> {
  const base = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;
  const r = await getLive<{
    stargazers_count?: number;
    forks_count?: number;
    subscribers_count?: number;
    watchers_count?: number;
    open_issues_count?: number;
    pushed_at?: string;
    default_branch: string;
    description: string | null;
    topics?: string[];
  }>(base, signal);
  const c = await getLive<{ sha: string }>(`${base}/commits/${encodeURIComponent(r.default_branch)}`, signal);
  return {
    stars: r.stargazers_count ?? 0,
    forks: r.forks_count ?? 0,
    watchers: r.subscribers_count ?? r.watchers_count ?? 0,
    openIssues: r.open_issues_count ?? 0,
    pushedAt: r.pushed_at ?? "",
    defaultBranch: r.default_branch,
    headSha: c.sha,
    description: r.description ?? "",
    topics: r.topics ?? [],
  };
}

/** Open issues (newest activity first), for the Contribute view. One request, at most 100. */
export async function fetchOpenIssues(owner: string, name: string, signal: AbortSignal): Promise<import("../contribute").RawIssue[]> {
  return getLive(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/issues?state=open&sort=updated&per_page=100`, signal);
}

// ---------- smart refresh ----------

const raw = () => process.env.GITHUB_RAW_URL ?? "https://raw.githubusercontent.com";

export interface CompareFile {
  filename: string;
  status: "added" | "removed" | "modified" | "renamed" | "copied" | "changed" | "unchanged";
  previous_filename?: string;
}

/** Files that changed between two commits. GitHub lists at most 300; null means "too many, do a full import". */
export async function fetchCompare(owner: string, name: string, base: string, head: string, signal: AbortSignal): Promise<CompareFile[] | null> {
  const r = await getJson<{ files?: CompareFile[]; status?: string }>(
    `${api()}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/compare/${base}...${head}`,
    signal,
  );
  if (!r.files || r.files.length >= 300 || r.status === "diverged" || r.status === "behind") return null;
  return r.files;
}

/** One file's bytes at an exact commit, from raw.githubusercontent.com (not counted against the API limit). */
export async function fetchRawFile(owner: string, name: string, sha: string, path: string, signal: AbortSignal): Promise<Buffer> {
  const url = `${raw()}/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/${sha}/${path.split("/").map(encodeURIComponent).join("/")}`;
  const res = await fetch(url, { headers: { "User-Agent": "guidehub" }, signal });
  if (!res.ok) throw new ImportError(`Could not download ${path} (${res.status}).`, "upstream");
  return Buffer.from(await res.arrayBuffer());
}
