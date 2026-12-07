// The import pipeline: Validate → Discover → Download → Filter → Parse → Index → Save.
// Runs in-process for Milestone 2; every stage reports progress to the job record.

import "server-only";
import { randomUUID } from "node:crypto";
import { after } from "next/server";
import { getStore, type Job } from "../store";
import { parseGitHubUrl } from "../github";
import type { Repo } from "../types";
import { analyze, repoSlug, type RawFile } from "./analyze";
import { isTestPath, LIMITS, languageOf, skipReason } from "./filter";
import { fetchCompare, fetchMeta, fetchRawFile, fetchTarball, fetchTree, ImportError, type RepoMeta } from "./github";
import { readTarGz } from "./tar";
import { findHelpSpots } from "../contribute";
import { enrichGuide } from "../model/enrich";
import { getProvider, ModelError } from "../model";

export const STAGES = ["Validate", "Discover", "Download", "Filter", "Parse", "Explain", "Index"] as const;

type Report = (stage: (typeof STAGES)[number], progress: number, message: string) => Promise<void>;

export async function importRepo(owner: string, name: string, report: Report, signal: AbortSignal): Promise<{ repo: Repo; cached: boolean; message?: string }> {
  const started = Date.now();
  await report("Discover", 0.08, "Reading repository metadata");
  const meta = await fetchMeta(owner, name, signal);

  const store = getStore();
  const existing = await store.getRepo(repoSlug(meta.owner, meta.name));
  const provider = await getProvider();
  if (existing && existing.commitSha === meta.commitSha) {
    // Same commit: reuse the index. Only add model text if it is missing and a model is configured now.
    if (provider && !existing.generatedBy) {
      const enriched = await explain(existing, report, signal);
      await store.saveRepo(enriched);
      return { repo: enriched, cached: true };
    }
    await report("Index", 1, `Already up to date at ${meta.commitSha.slice(0, 7)}`);
    return { repo: existing, cached: true };
  }

  // Smart refresh: an older guide exists → fetch only the files that changed since its commit.
  if (existing && existing.tree && existing.source === "github") {
    const smart = await smartRefresh(existing, meta, report, signal, started).catch((e) => {
      if (e instanceof ImportError && e.code === "rate_limited") throw e;
      return null; // anything else: fall back to a full import
    });
    if (smart) {
      await report("Index", 0.92, `Re-indexing ${smart.changed.length} changed file${smart.changed.length === 1 ? "" : "s"}`);
      smart.repo.helpCount = findHelpSpots(smart.repo).length;
      await store.saveRepo(smart.repo, { changed: smart.changed, removed: smart.removed });
      const r = smart.repo.refresh!;
      return {
        repo: smart.repo,
        cached: false,
        message: `Smart refresh: ${r.changed} changed and ${r.removed} removed file${r.removed === 1 ? "" : "s"} re-indexed, ${smart.repo.files.length - r.changed} kept`,
      };
    }
  }

  // Big repos skip the tarball: pick the most useful files from the tree and fetch them one by one.
  const files = meta.sizeKb * 1024 > LIMITS.maxUnpackedBytes ? null : await fullFiles(meta, report, signal).catch((e) => {
    if (e instanceof ImportError && e.code === "too_large") return null;
    throw e;
  });
  const { raw, tree, bytes, skipped, note } = files ?? (await partialFiles(meta, report, signal));

  await report("Parse", 0.7, `Parsing ${raw.length} files`);
  const repo = analyze(meta, raw, tree, { treeFiles: tree.length, indexedFiles: raw.length, indexedBytes: bytes, skipped }, started);
  if (note) repo.unknowns = [note, ...repo.unknowns];

  const final = provider ? await explain(repo, report, signal) : repo;

  await report("Index", 0.92, "Saving files, chunks and guide");
  final.helpCount = findHelpSpots(final).length;
  final.tree = tree;
  final.refresh = { mode: "full", from: existing?.commitSha, to: meta.commitSha, changed: raw.length, removed: 0, at: new Date().toISOString() };
  await store.saveRepo(final);
  return { repo: final, cached: false };
}

type Picked = { raw: RawFile[]; tree: string[]; bytes: number; skipped: Record<string, number>; note?: string };

/** Keep files in order until the file or byte budget runs out; everything else is counted with its reason. */
function pick(entries: { path: string; size: number; data?: Buffer }[], maxFiles: number, skipped: Record<string, number>) {
  const kept: typeof entries = [];
  let bytes = 0;
  for (const e of entries) {
    let reason = skipReason(e.path, e.size, e.data);
    if (!reason && kept.length >= maxFiles) reason = "over file limit";
    if (!reason && bytes + e.size > LIMITS.maxIndexedBytes) reason = "over size budget";
    if (reason) {
      skipped[reason] = (skipped[reason] ?? 0) + 1;
      continue;
    }
    bytes += e.size;
    kept.push(e);
  }
  return { kept, bytes };
}

const toRaw = (path: string, data: Buffer): RawFile => ({ path, language: languageOf(path), content: data.toString("utf8").replace(/\r\n/g, "\n") });
// Shallow paths first, so a budget cut drops deep files rather than the README.
const byDepth = (a: { path: string }, b: { path: string }) => a.path.split("/").length - b.path.split("/").length || a.path.localeCompare(b.path);

async function fullFiles(meta: RepoMeta, report: Report, signal: AbortSignal): Promise<Picked> {
  await report("Download", 0.2, `Downloading ${meta.commitSha.slice(0, 7)}`);
  let lastTick = 0;
  const gz = await fetchTarball(meta, signal, (n) => {
    if (n - lastTick > 512 * 1024) {
      lastTick = n;
      void report("Download", 0.2 + Math.min(0.25, (n / LIMITS.maxTarballBytes) * 2), `Downloaded ${(n / 1024 / 1024).toFixed(1)} MB`);
    }
  });
  await report("Filter", 0.5, "Unpacking and filtering files");
  let entries;
  try {
    entries = readTarGz(gz, LIMITS.maxUnpackedBytes, { stripFirstDir: true });
  } catch {
    throw new ImportError("The archive could not be unpacked within the size limit.", "too_large");
  }
  if (!entries.length) throw new ImportError("The repository has no files.", "empty");
  const skipped: Record<string, number> = {};
  const { kept, bytes } = pick(entries.sort(byDepth), LIMITS.maxIndexedFiles, skipped);
  if (!kept.length) throw new ImportError("No readable source files were left after filtering.", "empty");
  return { raw: kept.map((e) => toRaw(e.path, e.data!)), tree: entries.map((e) => e.path), bytes, skipped };
}

/** Most files a partial import downloads one by one (raw downloads don't count against the API limit). */
const PARTIAL_MAX_FILES = 250;
/** Folders that explain less about how the code works (docs, assets, dot-folders like .github): picked after everything else. */
const LATER = /(^|\/)(\.[^/]+|docs?|examples?|samples?|website|site|assets?|static|public|third_party|fixtures?|testdata|locales?|i18n)\//i;

/** Big repos: choose files from the tree (source before tests and docs, shallow before deep), then fetch only those. */
async function partialFiles(meta: RepoMeta, report: Report, signal: AbortSignal): Promise<Picked> {
  await report("Download", 0.2, "Large repository: reading the file list");
  const { files, truncated } = await fetchTree(meta, signal);
  if (!files.length) throw new ImportError("The repository has no files.", "empty");
  const later = (p: string) => (isTestPath(p) || LATER.test(p) ? 1 : 0);
  files.sort((a, b) => later(a.path) - later(b.path) || byDepth(a, b));
  const skipped: Record<string, number> = {};
  const { kept } = pick(files, PARTIAL_MAX_FILES, skipped);

  const raw: RawFile[] = [];
  let bytes = 0;
  let done = 0;
  const queue = [...kept];
  await Promise.all(
    Array.from({ length: Math.min(8, queue.length) }, async () => {
      for (let f = queue.shift(); f; f = queue.shift()) {
        const data = await fetchRawFile(meta.owner, meta.name, meta.commitSha, f.path, signal).catch((e) => {
          if (signal.aborted) throw e;
          return null; // one missing file shouldn't sink the guide
        });
        const reason = data ? skipReason(f.path, data.length, data) : "download failed";
        if (reason) skipped[reason] = (skipped[reason] ?? 0) + 1;
        else {
          raw.push(toRaw(f.path, data!));
          bytes += data!.length;
        }
        if (++done % 10 === 0) await report("Download", 0.2 + 0.3 * (done / kept.length), `Fetched ${done}/${kept.length} files`);
      }
    }),
  );
  if (!raw.length) throw new ImportError("No readable source files were left after filtering.", "empty");
  raw.sort(byDepth);
  const mb = Math.round(meta.sizeKb / 1024);
  const note =
    `Partial import: this repository is large${mb ? ` (about ${mb} MB)` : ""}, so GuideHub indexed ${raw.length} of ${files.length} files, ` +
    `source code first, then tests and docs.${truncated ? " GitHub listed only part of the file tree." : ""} Answers can miss files that were not indexed.`;
  return { raw, tree: files.map((f) => f.path), bytes, skipped, note };
}

/** Most files a smart refresh will fetch one by one; past this a tarball is cheaper. */
const SMART_MAX_FILES = 80;

/**
 * Re-index only what changed: ask GitHub which files differ between the guide's commit and the new head,
 * download just those, re-run analysis over old + new files, and keep model-written text where it still applies.
 */
async function smartRefresh(old: Repo, meta: RepoMeta, report: Report, signal: AbortSignal, started: number) {
  await report("Download", 0.2, `Comparing ${old.commitSha.slice(0, 7)}...${meta.commitSha.slice(0, 7)}`);
  const diff = await fetchCompare(meta.owner, meta.name, old.commitSha, meta.commitSha, signal);
  if (!diff) return null;
  const tree = new Set(old.tree);
  const removed = new Set<string>();
  const toFetch: string[] = [];
  for (const f of diff) {
    if (f.status === "removed") {
      removed.add(f.filename);
      tree.delete(f.filename);
      continue;
    }
    if (f.status === "renamed" && f.previous_filename) {
      removed.add(f.previous_filename);
      tree.delete(f.previous_filename);
    }
    tree.add(f.filename);
    toFetch.push(f.filename);
  }
  if (toFetch.length > SMART_MAX_FILES) return null;

  const fresh = new Map<string, RawFile | null>(); // null = changed but now skipped (binary, too large…)
  const skipped: Record<string, number> = { ...(old.stats?.skipped ?? {}) };
  let done = 0;
  const queue = [...toFetch];
  await Promise.all(
    Array.from({ length: Math.min(6, queue.length) }, async () => {
      for (let path = queue.shift(); path; path = queue.shift()) {
        const pre = skipReason(path, 0);
        if (pre) {
          fresh.set(path, null);
          continue;
        }
        const data = await fetchRawFile(meta.owner, meta.name, meta.commitSha, path, signal);
        const reason = skipReason(path, data.length, data);
        fresh.set(path, reason ? null : { path, language: languageOf(path), content: data.toString("utf8").replace(/\r\n/g, "\n") });
        done++;
        await report("Download", 0.2 + 0.3 * (done / toFetch.length), `Fetched ${done}/${toFetch.length} changed files`);
      }
    }),
  );

  await report("Parse", 0.7, "Re-analyzing with the changed files");
  const kept: RawFile[] = old.files
    .filter((f) => !removed.has(f.path) && !fresh.has(f.path))
    .map((f) => ({ path: f.path, language: f.language, content: f.content }));
  const added = [...fresh.values()].filter((f): f is RawFile => !!f);
  const rawFiles = [...kept, ...added].sort((a, b) => a.path.split("/").length - b.path.split("/").length || a.path.localeCompare(b.path));
  const bytes = rawFiles.reduce((a, f) => a + Buffer.byteLength(f.content), 0);
  if (rawFiles.length > LIMITS.maxIndexedFiles || bytes > LIMITS.maxIndexedBytes) return null; // grew past the budget: full import decides what to drop
  const repo = analyze(meta, rawFiles, [...tree], { treeFiles: tree.size, indexedFiles: rawFiles.length, indexedBytes: bytes, skipped }, started);

  // Keep model-written text for parts the change didn't touch.
  const touched = new Set([...fresh.keys(), ...removed]);
  if (old.generatedBy) {
    const oldMods = new Map(old.modules.map((m) => [m.id, m]));
    repo.modules = repo.modules.map((m) => {
      const o = oldMods.get(m.id);
      return o && !m.paths.some((p) => touched.has(p)) && o.paths.length === m.paths.length ? { ...m, summary: o.summary } : m;
    });
    const oldSteps = new Map(old.readingPath.map((s) => [s.path, s.teaches]));
    repo.readingPath = repo.readingPath.map((s) => (oldSteps.has(s.path) && !touched.has(s.path) ? { ...s, teaches: oldSteps.get(s.path)! } : s));
    const readmeTouched = [...touched].some((p) => /^readme/i.test(p));
    if (!readmeTouched) repo.summary = old.summary;
    repo.generatedBy = old.generatedBy;
    repo.unknowns = [`Smart refresh: model-written notes were kept for files that did not change since ${old.commitSha.slice(0, 7)}.`, ...repo.unknowns.filter((u) => !u.startsWith("This guide was assembled"))];
  }
  repo.tree = [...tree];
  repo.refresh = { mode: "incremental", from: old.commitSha, to: meta.commitSha, changed: added.length, removed: removed.size + (fresh.size - added.length), at: new Date().toISOString() };
  const changed = [...fresh.keys()].filter((p) => fresh.get(p));
  const gone = [...removed, ...[...fresh.keys()].filter((p) => !fresh.get(p))];
  return { repo, changed, removed: gone };
}

/** Model step. A failure keeps the heuristic guide and records why, instead of failing the import. */
async function explain(repo: Repo, report: Report, signal: AbortSignal): Promise<Repo> {
  const provider = await getProvider();
  await report("Explain", 0.78, `Writing explanations with ${provider?.model ?? "the model"}`);
  try {
    return await enrichGuide(repo, signal);
  } catch (e) {
    if (!(e instanceof ModelError)) console.error("[explain]", e);
    const why = e instanceof ModelError ? e.message : "unexpected error";
    return { ...repo, unknowns: [`The model step failed (${why}), so this guide uses file-structure heuristics only.`, ...repo.unknowns] };
  }
}

// ---------- jobs ----------

const g = globalThis as unknown as { __guidehubActive?: Map<string, string> };
const active = (g.__guidehubActive ??= new Map()); // "owner/name" → job id
const MAX_CONCURRENT = 2;

export async function startImport(
  url: string,
  opts: { onDone?: (slug: string) => Promise<void> } = {},
): Promise<{ job?: Job; error?: string; status: number }> {
  const parsed = parseGitHubUrl(url);
  if (!parsed.ok) return { error: parsed.error, status: 400 };
  const key = `${parsed.owner}/${parsed.name}`.toLowerCase();
  const store = getStore();

  const running = active.get(key);
  if (running) {
    const job = await store.getJob(running);
    if (job) {
      if (opts.onDone) void waitFor(job.id).then(async (slug) => { if (slug) await opts.onDone!(slug); }).catch(() => {});
      return { job, status: 200 };
    }
  }
  if (active.size >= MAX_CONCURRENT) return { error: "Too many imports are running. Try again in a minute.", status: 429 };

  const job: Job = {
    id: randomUUID(),
    owner: parsed.owner,
    name: parsed.name,
    status: "running",
    stage: "Validate",
    progress: 0.03,
    message: "URL accepted",
    startedAt: new Date().toISOString(),
  };
  await store.saveJob(job);
  active.set(key, job.id);

  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), LIMITS.timeoutMs + (process.env.ANTHROPIC_API_KEY ? 240_000 : 0));
  const report: Report = async (stage, progress, message) => {
    Object.assign(job, { stage, progress, message });
    await store.saveJob(job);
  };

  const task = importRepo(parsed.owner, parsed.name, report, ctl.signal)
    .then(async ({ repo, cached, message }) => {
      Object.assign(job, {
        status: "done",
        stage: "Index",
        progress: 1,
        repoSlug: repo.slug,
        message: message ?? (cached ? "Guide already up to date" : `Indexed ${repo.files.length} files`),
        finishedAt: new Date().toISOString(),
      });
      await opts.onDone?.(repo.slug).catch(() => {});
    })
    .catch(async (e: unknown) => {
      const msg =
        e instanceof ImportError
          ? e.message
          : ctl.signal.aborted
            ? "The import took too long and was stopped."
            : "Something went wrong while importing. Try again.";
      if (!(e instanceof ImportError)) console.error("[import]", e);
      Object.assign(job, { status: "failed", error: msg, message: msg, finishedAt: new Date().toISOString() });
    })
    .finally(async () => {
      clearTimeout(timer);
      active.delete(key);
      await store.saveJob(job).catch(() => {});
    });
  // Serverless hosts (Vercel) freeze the function once the response is sent; after() keeps it running until the import ends.
  try {
    after(() => task);
  } catch {
    // not inside a request (scripts, tests): the promise just runs
  }

  return { job, status: 202 };
}

/** Resolve with the repo slug when a running job finishes (null if it fails). */
async function waitFor(id: string): Promise<string | null> {
  for (let i = 0; i < 600; i++) {
    const j = await getStore().getJob(id);
    if (!j || j.status === "failed") return null;
    if (j.status === "done") return j.repoSlug ?? null;
    await new Promise((r) => setTimeout(r, 1000));
  }
  return null;
}
