// Turns the static export in out/ into a folder that works from any sub-path
// (for hosted previews): rewrites absolute "/_next/" and "/icon.svg" URLs to relative ones.
// Some hosts reserve names starting with "_", so _next/ is renamed to next-static/
// and the RSC prefetch files (__next.*.txt, only used for client-side route changes) are dropped.
import { cpSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { spawnSync } from "node:child_process";

if (process.argv.includes("--build")) {
  // Cross-platform "STATIC_EXPORT=1 next build" (works in Windows shells too).
  const r = spawnSync("npx", ["next", "build"], { stdio: "inherit", shell: true, env: { ...process.env, STATIC_EXPORT: "1" } });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

const src = "out";
const dest = process.argv.slice(2).find((a) => !a.startsWith("--")) ?? "preview";
rmSync(dest, { recursive: true, force: true });
cpSync(src, dest, { recursive: true });
renameSync(join(dest, "_next"), join(dest, "next-static"));
for (const f of readdirSync(dest)) if (f.startsWith("__next.") || f.startsWith("_not-found") || f === "404.html") rmSync(join(dest, f), { recursive: true });

const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
// Build manifests (_buildManifest.js etc.) are not loaded by an exported app-router page.
for (const f of walk(dest)) if (/(^|\/)_[^/]*$/.test(f.replaceAll("\\", "/"))) rmSync(f);
let n = 0;
for (const f of walk(dest)) {
  if (!/\.(html|js|css|txt)$/.test(f)) continue;
  const before = readFileSync(f, "utf8");
  const after = before.replaceAll('"/_next/', '"./next-static/').replaceAll("'/_next/", "'./next-static/").replaceAll('"./_next/', '"./next-static/').replaceAll('"/icon.svg', '"./icon.svg').replaceAll("url(/_next/", "url(./next-static/").replaceAll("/_next/static/", "./next-static/static/");
  if (after !== before) {
    writeFileSync(f, after);
    n++;
  }
}
// Snapshot guides: every guide in .data/repos (from real imports) ships as static JSON.
const data = join(".data", "repos");
let guides = 0;
try {
  const { mkdirSync } = await import("node:fs");
  mkdirSync(join(dest, "guides"), { recursive: true });
  const summaries = [];
  for (const f of readdirSync(data).filter((x) => x.endsWith(".json"))) {
    const repo = JSON.parse(readFileSync(join(data, f), "utf8"));
    writeFileSync(join(dest, "guides", f), JSON.stringify(repo));
    summaries.push({
      slug: repo.slug, owner: repo.owner, name: repo.name, description: repo.description, commitSha: repo.commitSha,
      analyzedAt: repo.analyzedAt, color: repo.color, stack: repo.stack, fileCount: repo.files.length,
      readingMinutes: repo.readingPath.reduce((a, s) => a + s.minutes, 0), readingPaths: repo.readingPath.map((s) => s.path),
      helpCount: repo.helpCount ?? 0,
    });
    guides++;
  }
  writeFileSync(join(dest, "guides", "index.json"), JSON.stringify({ repos: summaries }));
  // "Add your repo" directory snapshot: listings whose guide is in the snapshot.
  let listings = [];
  try {
    listings = JSON.parse(readFileSync(join(data, "..", "listings.json"), "utf8"));
  } catch {
    /* no listings */
  }
  const bySlug = new Map(summaries.map((r) => [r.slug, r]));
  const entries = listings
    .filter((l) => bySlug.has(l.slug))
    .map(({ jobId, ...l }) => ({ ...l, guide: bySlug.get(l.slug), status: "listed" }));
  writeFileSync(join(dest, "guides", "listings.json"), JSON.stringify({ listings: entries }));
} catch {
  /* no imports yet: preview runs on samples only */
}
console.log(`snapshot guides: ${guides}`);
// Real GitHub search results saved on a date, for Explore (the hosted preview can't call GitHub).
try {
  const { mkdirSync } = await import("node:fs");
  mkdirSync(join(dest, "guides"), { recursive: true });
  for (const f of ["explore-snapshot.json", "communities-snapshot.json"]) cpSync(join("data", f), join(dest, "guides", f));
  console.log("explore + communities snapshots: copied");
} catch (e) {
  console.log(`explore snapshot: skipped (${e.message})`);
}
console.log(`preview ready in ${dest}/ (${n} files rewritten)`);
