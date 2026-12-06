// "Add your repo": maintainers list a public repository for contributors.
// Shared by the API (validation) and the UI (types, tag list).

import { parseGitHubUrl } from "./github";
import type { RepoSummary } from "./store";

export const HELP_TAGS = ["docs", "tests", "bugs", "frontend", "backend", "design", "translations", "performance"] as const;
export type HelpTag = (typeof HELP_TAGS)[number];

export interface Listing {
  slug: string;
  owner: string;
  name: string;
  /** What the maintainer wants help with, in their words. */
  helpWith: string;
  tags: HelpTag[];
  /** GitHub login of the person who listed it. */
  maintainer: string;
  /** True when they signed in with GitHub and have push access to the repo. */
  verified?: boolean;
  addedAt: string;
  /** Import job that builds the guide; the listing shows once the guide exists. */
  jobId?: string;
}

export interface ListingInput {
  url: string;
  helpWith: string;
  tags: string[];
  maintainer: string;
}

export type ListingCheck = { ok: true; owner: string; name: string; helpWith: string; tags: HelpTag[]; maintainer: string } | { ok: false; error: string };

const HANDLE = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;

export function checkListing(i: Partial<ListingInput>, signedInAs?: string): ListingCheck {
  const parsed = parseGitHubUrl(typeof i.url === "string" ? i.url : "");
  if (!parsed.ok) return { ok: false, error: parsed.error };
  const helpWith = (typeof i.helpWith === "string" ? i.helpWith : "").replace(/\s+/g, " ").trim();
  if (helpWith.length < 10) return { ok: false, error: "Say in a sentence what you'd like help with (at least 10 characters)." };
  if (helpWith.length > 400) return { ok: false, error: "Keep the help note under 400 characters." };
  const tags = [...new Set(Array.isArray(i.tags) ? i.tags : [])].filter((t): t is HelpTag => (HELP_TAGS as readonly string[]).includes(t as string));
  if (!tags.length) return { ok: false, error: "Pick at least one kind of help." };
  const maintainer = signedInAs ?? (typeof i.maintainer === "string" ? i.maintainer : "").replace(/^@/, "").trim();
  if (!HANDLE.test(maintainer)) return { ok: false, error: "Enter your GitHub username (letters, numbers and dashes)." };
  return { ok: true, owner: parsed.owner, name: parsed.name, helpWith, tags, maintainer };
}

export interface DirectoryEntry extends Listing {
  /** Present once the guide is built. */
  guide?: RepoSummary;
  status: "importing" | "listed" | "failed";
  error?: string;
  /** Live GitHub numbers (server only; missing offline or in the static preview). */
  live?: { stars: number; forks: number; openIssues: number; pushedAt: string };
}
