import type { Citation, CiteRef, Repo } from "./types";

export function fileLines(content: string): string[] {
  return content.replace(/\n$/, "").split("\n");
}

/** Resolve a CiteRef to exact lines. Throws if the evidence is not in the file. */
export function resolveCite(repo: Repo, ref: CiteRef): Citation {
  const file = repo.files.find((f) => f.path === ref.path);
  if (!file) throw new Error(`[${repo.slug}] cited file missing: ${ref.path}`);
  const lines = fileLines(file.content);
  let start: number;
  if (ref.line !== undefined) {
    if (ref.line < 1 || ref.line > lines.length) throw new Error(`[${repo.slug}] line ${ref.line} outside ${ref.path}`);
    start = ref.line;
  } else {
    const hits = lines.flatMap((l, i) => (ref.find !== undefined && l.includes(ref.find) ? [i] : []));
    if (hits.length !== 1) {
      throw new Error(`[${repo.slug}] "${ref.find}" matched ${hits.length} lines in ${ref.path}`);
    }
    start = hits[0] + 1;
  }
  const end = Math.min(lines.length, start + (ref.lines ?? 1) - 1);
  return { path: ref.path, start, end };
}

/** Application-side check from the plan: a citation must point at real lines. */
export function isValidCitation(repo: Repo, c: Citation): boolean {
  const file = repo.files.find((f) => f.path === c.path);
  if (!file) return false;
  const n = fileLines(file.content).length;
  return Number.isInteger(c.start) && Number.isInteger(c.end) && c.start >= 1 && c.end >= c.start && c.end <= n;
}

export function citeLabel(c: Citation): string {
  return c.start === c.end ? `${c.path}:${c.start}` : `${c.path}:${c.start}-${c.end}`;
}
