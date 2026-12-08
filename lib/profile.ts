// Contributor profile: languages you want to work in and the issues you picked, with progress.
// Signed in → saved on the server (per GitHub login). Signed out → this browser's localStorage.

export const ISSUE_STATUSES = ["saved", "working", "pr", "done"] as const;
export type IssueStatus = (typeof ISSUE_STATUSES)[number];

export const STATUS_LABEL: Record<IssueStatus, string> = {
  saved: "Saved",
  working: "Working on it",
  pr: "PR opened",
  done: "Merged",
};

export interface SavedIssue {
  owner: string;
  name: string;
  number: number;
  title: string;
  url: string;
  labels: string[];
  status: IssueStatus;
  savedAt: string;
  updatedAt: string;
  note?: string;
}

export interface Profile {
  languages: string[];
  saved: SavedIssue[];
  /** Display name shown when not signed in (signed in, the GitHub name is used). */
  name?: string;
  /** Chosen retro avatar (index into AVATAR_COUNT); unset = picked from the name. */
  avatar?: number;
}

/** How many retro avatar styles there are to choose from. */
export const AVATAR_COUNT = 12;

export const EMPTY_PROFILE: Profile = { languages: [], saved: [] };

export const issueKey = (i: { owner: string; name: string; number: number }) => `${i.owner}/${i.name}#${i.number}`.toLowerCase();

/** Validate and trim untrusted profile JSON (from a request body or localStorage). */
export function cleanProfile(x: unknown): Profile {
  const p = (x ?? {}) as Partial<Profile>;
  const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
  const languages = (Array.isArray(p.languages) ? p.languages : []).map((l) => str(l, 30)).filter(Boolean).slice(0, 6);
  const seen = new Set<string>();
  const saved: SavedIssue[] = [];
  for (const raw of Array.isArray(p.saved) ? p.saved : []) {
    const i = raw as Partial<SavedIssue>;
    const number = Number(i.number);
    const owner = str(i.owner, 100);
    const name = str(i.name, 100);
    const url = str(i.url, 300);
    if (!owner || !name || !Number.isInteger(number) || number < 1 || !/^https:\/\/github\.com\//.test(url)) continue;
    const k = issueKey({ owner, name, number });
    if (seen.has(k)) continue;
    seen.add(k);
    saved.push({
      owner,
      name,
      number,
      title: str(i.title, 300),
      url,
      labels: (Array.isArray(i.labels) ? i.labels : []).map((l) => str(l, 50)).filter(Boolean).slice(0, 6),
      status: (ISSUE_STATUSES as readonly string[]).includes(i.status as string) ? (i.status as IssueStatus) : "saved",
      savedAt: str(i.savedAt, 40) || new Date().toISOString(),
      updatedAt: str(i.updatedAt, 40) || new Date().toISOString(),
      note: str(i.note, 500) || undefined,
    });
    if (saved.length >= 200) break;
  }
  const name = str(p.name, 40).trim() || undefined;
  const avatar = Number.isInteger(p.avatar) && (p.avatar as number) >= 0 && (p.avatar as number) < AVATAR_COUNT ? (p.avatar as number) : undefined;
  return { languages, saved, name, avatar };
}

/** Most-used languages across a user's own recent repos (forks skipped). */
export function topLanguages(repos: { language?: string | null; fork?: boolean }[], n = 3): string[] {
  const count = new Map<string, number>();
  for (const r of repos) if (r.language && !r.fork) count.set(r.language, (count.get(r.language) ?? 0) + 1);
  return [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([l]) => l);
}

/** Local calendar day, YYYY-MM-DD. */
export function dayKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Days in a row with reading, counting back from today (or yesterday, so the streak survives until tonight). */
export function readingStreak(days: string[], today = new Date()): number {
  const set = new Set(days);
  const d = new Date(today);
  if (!set.has(dayKey(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (set.has(dayKey(d))) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}
