// Open source communities that are actively opening new public repos.
// Each community is a set of GitHub orgs; one GitHub search finds the repos they created recently.
// Client-safe: the server route and the static preview both use it.

import { mapSearch, type ExploreRepo } from "./explore";

export interface Community {
  id: string;
  name: string;
  blurb: string;
  orgs: string[];
  /** GitHub qualifiers to use instead of orgs: finds active repos (pushed recently), not new ones. */
  search?: string;
  /** Where the community lists itself, e.g. the GSoC organizations page. */
  more?: { label: string; url: string };
}

// GSoC first; the rest ordered by how many new public repos each opened in the 6 months before the snapshot (OpenJS: not in it).
export const COMMUNITIES: Community[] = [
  {
    id: "gsoc",
    name: "Google Summer of Code",
    blurb: "Active repos tagged #gsoc: projects that mentor GSoC contributors. Check the official org list for this year's orgs and ideas.",
    orgs: [],
    search: "topic:gsoc",
    more: { label: "GSoC organizations", url: "https://summerofcode.withgoogle.com/programs" },
  },
  { id: "company", name: "Company open source", blurb: "Google, Microsoft and Meta research open new projects almost every day.", orgs: ["google", "microsoft", "facebookresearch"] },
  { id: "apache", name: "Apache Software Foundation", blurb: "Data, big-data and server projects run by the ASF.", orgs: ["apache"] },
  { id: "ai", name: "Open AI & ML", blurb: "PyTorch and Hugging Face libraries, models and tools.", orgs: ["pytorch", "huggingface"] },
  { id: "mozilla", name: "Mozilla", blurb: "Firefox, Mozilla.ai and the open web.", orgs: ["mozilla", "mozilla-ai", "mozilla-mobile"] },
  { id: "cncf", name: "Cloud Native (CNCF)", blurb: "Kubernetes, its SIGs and OpenTelemetry.", orgs: ["kubernetes", "kubernetes-sigs", "cncf", "open-telemetry"] },
  { id: "ossf", name: "Open Source Security", blurb: "OpenSSF and Sigstore: supply-chain security tools.", orgs: ["ossf", "sigstore"] },
  { id: "python", name: "Python", blurb: "CPython, the PSF and the Python Packaging Authority.", orgs: ["python", "pypa", "psf"] },
  { id: "rust", name: "Rust", blurb: "The Rust project and its embedded working group.", orgs: ["rust-lang", "rust-embedded"] },
  { id: "eclipse", name: "Eclipse Foundation", blurb: "Jakarta EE, Theia and other Eclipse projects.", orgs: ["eclipse", "eclipse-ee4j", "eclipse-theia"] },
  { id: "openjs", name: "OpenJS Foundation", blurb: "Node.js, Express, Electron and webpack.", orgs: ["nodejs", "openjs-foundation", "expressjs", "electron", "webpack"] },
];

export const NEW_REPO_DAYS = 180;

export interface CommunityResult {
  /** New public repos the community opened in the last NEW_REPO_DAYS days (active repos for a `search` community). */
  total: number;
  repos: (ExploreRepo & { createdAt: string })[];
  webUrl: string;
  snapshotAt?: string;
}

/** New, unarchived public repos (GitHub search leaves out forks and private repos by default) from the community's orgs, most-starred first. */
export function communitySearchString(c: Community, now = new Date()): string {
  const since = new Date(now.getTime() - NEW_REPO_DAYS * 86_400_000).toISOString().slice(0, 10);
  if (c.search) return `${c.search} pushed:>${since} archived:false`;
  return [...c.orgs.map((o) => `org:${o}`), `created:>${since}`, "archived:false"].join(" ");
}

export function communitySearchPath(c: Community, now = new Date()): string {
  return `/search/repositories?q=${encodeURIComponent(communitySearchString(c, now))}&sort=stars&order=desc&per_page=9`;
}

export function communityWebUrl(c: Community, now = new Date()): string {
  return `https://github.com/search?q=${encodeURIComponent(communitySearchString(c, now))}&type=repositories&s=stars&o=desc`;
}

export function mapCommunity(c: Community, raw: { total_count?: number; items?: unknown[] }, now = new Date()): CommunityResult {
  const items = Array.isArray(raw.items) ? (raw.items as { created_at?: string }[]) : [];
  const { repos, total } = mapSearch({ mode: "repos" }, { ...raw, items });
  // mapSearch drops private repos, so match each mapped repo back to its item by URL.
  const created = new Map(items.map((i) => [(i as { html_url?: string }).html_url, i.created_at ?? ""]));
  return { total, repos: repos.map((r) => ({ ...r, createdAt: created.get(r.url) ?? "" })), webUrl: communityWebUrl(c, now) };
}

export const communityById = (id: string | null) => COMMUNITIES.find((c) => c.id === id);
