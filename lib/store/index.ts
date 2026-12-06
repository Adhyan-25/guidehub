// Storage for imported guides and import jobs.
// DATABASE_URL set → Postgres (db/schema.sql). Otherwise → JSON files in .data/ (zero setup).

import "server-only";
import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chunkRepo, hybridRetrieve, rankChunks, tokenize, type Chunk, type Hit } from "../search";
import { findHelpSpots } from "../contribute";
import type { Listing } from "../listings";
import type { Repo, SearchEngine } from "../types";

export type JobStatus = "queued" | "running" | "done" | "failed";

export interface Job {
  id: string;
  owner: string;
  name: string;
  status: JobStatus;
  stage: string;
  progress: number;
  message: string;
  error?: string;
  repoSlug?: string;
  startedAt: string;
  finishedAt?: string;
}

export interface RepoSummary {
  slug: string;
  owner: string;
  name: string;
  description: string;
  commitSha: string;
  analyzedAt: string;
  color: string;
  stack: string[];
  fileCount: number;
  readingMinutes: number;
  readingPaths: string[];
  /** Contribution spots found in the code. */
  helpCount: number;
}

export interface Store {
  kind: "file" | "postgres";
  getRepo(slug: string): Promise<Repo | null>;
  /** Save a guide. With `delta`, only those files (and their chunks) are rewritten: a smart refresh. */
  saveRepo(repo: Repo, delta?: RepoDelta): Promise<void>;
  listRepos(): Promise<RepoSummary[]>;
  saveJob(job: Job): Promise<void>;
  getJob(id: string): Promise<Job | null>;
  /** Find the chunks that best match a question. */
  search(repo: Repo, question: string, k: number): Promise<SearchResult>;
  /** "Add your repo" directory: one listing per repo, newest first. */
  saveListing(l: Listing): Promise<void>;
  listListings(): Promise<Listing[]>;
  /** Small JSON documents by namespace + key: sessions, per-user guides, contributor profiles. null deletes. */
  kvGet<T>(ns: KvNamespace, key: string): Promise<T | null>;
  kvSet<T>(ns: KvNamespace, key: string, value: T | null): Promise<void>;
}

export interface RepoDelta {
  changed: string[];
  removed: string[];
}

export type KvNamespace = "sessions" | "user-guides" | "profiles";

export interface SearchResult {
  engine: SearchEngine;
  hits: Hit[];
}

/** Terms stored for Postgres full-text search: same tokens as ranking, minus ones the 'simple' parser would split. */
export function ftsTerms(text: string): string[] {
  return tokenize(text).filter((t) => /^[a-z0-9]+$/.test(t));
}

export function summarize(r: Repo): RepoSummary {
  return {
    slug: r.slug,
    owner: r.owner,
    name: r.name,
    description: r.description,
    commitSha: r.commitSha,
    analyzedAt: r.analyzedAt,
    color: r.color,
    stack: r.stack,
    fileCount: r.files.length,
    readingMinutes: r.readingPath.reduce((a, s) => a + s.minutes, 0),
    readingPaths: r.readingPath.map((s) => s.path),
    helpCount: r.helpCount ?? (r.files[0]?.content ? findHelpSpots(r).length : 0),
  };
}

const SAFE_SLUG = /^[a-z0-9._-]+--[a-z0-9._-]+$/;

/** Write to a temp file, then rename over the target: a reader or a crash never sees half a file. */
async function writeAtomic(path: string, data: string) {
  const tmp = `${path}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmp, data);
  await rename(tmp, path);
}

const isMissing = (e: unknown) => (e as NodeJS.ErrnoException)?.code === "ENOENT";

/** A job still "running" this long after it started died with its process (restart, deploy, serverless cut-off). */
const STALE_JOB_MS = 7 * 60_000; // longer than the longest import timeout in lib/import/run.ts

export function settleStaleJob(job: Job, now = Date.now()): Job {
  if (job.status !== "running" || now - Date.parse(job.startedAt) < STALE_JOB_MS) return job;
  const error = "The import was interrupted. Try again.";
  return { ...job, status: "failed", error, message: error };
}

// ---------- file store ----------

class FileStore implements Store {
  kind = "file" as const;
  private jobs = new Map<string, Job>();
  /** Listing saves run one at a time, so two at once can't overwrite each other. */
  private listingLock: Promise<void> = Promise.resolve();
  constructor(private dir: string) {}

  private async ensure() {
    await mkdir(join(this.dir, "repos"), { recursive: true });
    await mkdir(join(this.dir, "summaries"), { recursive: true });
  }
  private summaryPath(slug: string) {
    return join(this.dir, "summaries", `${slug}.json`);
  }
  /** Small per-guide summary, so listing guides doesn't parse every full guide. Built on demand for older data. */
  private async summary(slug: string): Promise<RepoSummary | null> {
    try {
      return JSON.parse(await readFile(this.summaryPath(slug), "utf8")) as RepoSummary;
    } catch {
      const repo = await this.getRepo(slug);
      if (!repo) return null;
      const s = summarize(repo);
      await writeAtomic(this.summaryPath(slug), JSON.stringify(s)).catch(() => {});
      return s;
    }
  }
  async getRepo(slug: string) {
    if (!SAFE_SLUG.test(slug)) return null;
    try {
      return JSON.parse(await readFile(join(this.dir, "repos", `${slug}.json`), "utf8")) as Repo;
    } catch {
      return null;
    }
  }
  async saveRepo(repo: Repo) {
    await this.ensure();
    await writeAtomic(join(this.dir, "repos", `${repo.slug}.json`), JSON.stringify(repo));
    await writeAtomic(this.summaryPath(repo.slug), JSON.stringify(summarize(repo)));
  }
  async listRepos() {
    await this.ensure();
    const names = (await readdir(join(this.dir, "repos"))).filter((n) => n.endsWith(".json") && SAFE_SLUG.test(n.slice(0, -5)));
    const repos = await Promise.all(names.map((n) => this.summary(n.slice(0, -5))));
    return repos.filter((r): r is RepoSummary => !!r).sort((a, b) => b.analyzedAt.localeCompare(a.analyzedAt));
  }
  async saveJob(job: Job) {
    this.jobs.set(job.id, { ...job });
  }
  async getJob(id: string) {
    return this.jobs.get(id) ?? null;
  }
  async search(repo: Repo, question: string, k: number): Promise<SearchResult> {
    return { engine: "hybrid", hits: hybridRetrieve(repo, question, k) };
  }
  async listListings(): Promise<Listing[]> {
    let text: string;
    try {
      text = await readFile(join(this.dir, "listings.json"), "utf8");
    } catch (e) {
      if (isMissing(e)) return [];
      throw e;
    }
    // A file that doesn't parse throws instead of reading as empty: the next save would wipe every listing.
    const all = JSON.parse(text) as Listing[];
    return all.sort((a, b) => b.addedAt.localeCompare(a.addedAt));
  }
  private kvPath(ns: KvNamespace, key: string) {
    return join(this.dir, "kv", ns, `${createHash("sha256").update(key).digest("hex").slice(0, 40)}.json`);
  }
  async kvGet<T>(ns: KvNamespace, key: string): Promise<T | null> {
    try {
      return JSON.parse(await readFile(this.kvPath(ns, key), "utf8")) as T;
    } catch {
      return null;
    }
  }
  async kvSet<T>(ns: KvNamespace, key: string, value: T | null) {
    const p = this.kvPath(ns, key);
    if (value === null) {
      await rm(p, { force: true });
      return;
    }
    await mkdir(join(this.dir, "kv", ns), { recursive: true });
    await writeAtomic(p, JSON.stringify(value));
  }
  async saveListing(l: Listing) {
    const run = this.listingLock.then(async () => {
      await this.ensure();
      const all = (await this.listListings()).filter((x) => x.slug !== l.slug);
      await writeAtomic(join(this.dir, "listings.json"), JSON.stringify([l, ...all], null, 1));
    });
    this.listingLock = run.catch(() => {});
    return run;
  }
}

// ---------- postgres store ----------

class PgStore implements Store {
  kind = "postgres" as const;
  private ready: Promise<import("pg").Pool>;

  constructor(url: string) {
    this.ready = (async () => {
      const { Pool } = (await import("pg")).default ?? (await import("pg"));
      const pool = new Pool({ connectionString: url, max: 5 });
      const schema = await readFile(join(process.cwd(), "db", "schema.sql"), "utf8");
      await pool.query(schema);
      return pool;
    })();
  }

  async getRepo(slug: string) {
    const pool = await this.ready;
    const g = await pool.query(
      `select r.id, g.guide from repositories r join guides g on g.repository_id = r.id and g.commit_sha = r.analyzed_commit_sha where r.slug = $1`,
      [slug],
    );
    if (!g.rowCount) return null;
    const files = await pool.query(`select path, content from files where repository_id = $1`, [g.rows[0].id]);
    const content = new Map(files.rows.map((f) => [f.path as string, f.content as string]));
    const guide = g.rows[0].guide as Repo;
    guide.files = guide.files.map((f) => ({ ...f, content: content.get(f.path) ?? "" }));
    return guide;
  }

  async saveRepo(repo: Repo, delta?: RepoDelta) {
    const pool = await this.ready;
    const c = await pool.connect();
    try {
      await c.query("begin");
      const r = await c.query(
        `insert into repositories (slug, owner, name, default_branch, analyzed_commit_sha, description, analysis_status)
         values ($1,$2,$3,$4,$5,$6,'ready')
         on conflict (slug) do update set default_branch = excluded.default_branch, analyzed_commit_sha = excluded.analyzed_commit_sha,
           description = excluded.description, analysis_status = 'ready', updated_at = now()
         returning id`,
        [repo.slug, repo.owner, repo.name, repo.defaultBranch, repo.commitSha, repo.description],
      );
      const id = r.rows[0].id as number;
      // Full save: replace every file. Smart refresh: replace only changed/removed files; other rows and chunks stay.
      // Either way it is one transaction, so a failure never leaves a half index.
      const rewrite = delta ? new Set([...delta.changed, ...delta.removed]) : null;
      if (rewrite) await c.query(`delete from files where repository_id = $1 and path = any($2::text[])`, [id, [...rewrite]]);
      else await c.query(`delete from files where repository_id = $1`, [id]);
      const files = rewrite ? repo.files.filter((f) => rewrite.has(f.path)) : repo.files;
      // One statement for all files (a round trip per file is seconds on a hosted database).
      const ins = await c.query(
        `insert into files (repository_id, path, language, content_hash, size, content)
         select $1, * from unnest($2::text[], $3::text[], $4::text[], $5::int[], $6::text[]) returning id, path`,
        [
          id,
          files.map((f) => f.path),
          files.map((f) => f.language),
          files.map((f) => createHash("sha1").update(f.content).digest("hex")),
          files.map((f) => Buffer.byteLength(f.content)),
          files.map((f) => f.content),
        ],
      );
      const fileIds = new Map<string, number>(ins.rows.map((r) => [r.path as string, r.id as number]));
      const chunks = chunkRepo({ ...repo, files });
      for (let i = 0; i < chunks.length; i += 500) {
        const batch = chunks.slice(i, i + 500);
        const terms = batch.map((ch) => ftsTerms(ch.text));
        await c.query(
          `insert into chunks (file_id, start_line, end_line, content, terms, tokens)
           select * from unnest($1::int[], $2::int[], $3::int[], $4::text[], $5::text[], $6::int[])`,
          [
            batch.map((ch) => fileIds.get(ch.path)),
            batch.map((ch) => ch.start),
            batch.map((ch) => ch.end),
            batch.map((ch) => ch.text),
            terms.map((t) => t.join(" ")),
            batch.map((ch) => tokenize(ch.text).length),
          ],
        );
      }
      const guide = { ...repo, files: repo.files.map((f) => ({ ...f, content: "" })) };
      await c.query(
        `insert into guides (repository_id, commit_sha, guide) values ($1,$2,$3)
         on conflict (repository_id, commit_sha) do update set guide = excluded.guide, created_at = now()`,
        [id, repo.commitSha, guide],
      );
      // Only the guide at the analyzed commit is ever read.
      await c.query(`delete from guides where repository_id = $1 and commit_sha <> $2`, [id, repo.commitSha]);
      await c.query("commit");
    } catch (e) {
      await c.query("rollback");
      throw e;
    } finally {
      c.release();
    }
  }

  async listRepos() {
    const pool = await this.ready;
    const res = await pool.query(
      `select g.guide - 'files' as guide, (select count(*) from files f where f.repository_id = r.id)::int as n
       from repositories r join guides g on g.repository_id = r.id and g.commit_sha = r.analyzed_commit_sha
       order by r.updated_at desc`,
    );
    return res.rows.map((row) => summarize({ ...(row.guide as Repo), files: Array.from({ length: row.n }) as Repo["files"] }));
  }

  /**
   * Postgres full-text search finds candidate chunks (any query term, GIN index), then the
   * same BM25 ranking as the JSON store reorders them using repo-wide term counts.
   */
  async search(repo: Repo, question: string, k: number): Promise<SearchResult> {
    const terms = [...new Set(ftsTerms(question))];
    if (!terms.length) return { engine: "postgres-hybrid", hits: hybridRetrieve(repo, question, k, []) };
    const pool = await this.ready;
    const repoId = `(select r.id from repositories r where r.slug = $1)`;
    const [cand, stats] = await Promise.all([
      pool.query(
        `select f.path, c.start_line, c.end_line, c.content
         from chunks c join files f on f.id = c.file_id
         where f.repository_id = ${repoId} and c.tsv @@ to_tsquery('simple', $2)
         order by ts_rank_cd(c.tsv, to_tsquery('simple', $2)) desc
         limit 200`,
        [repo.slug, terms.join(" | ")],
      ),
      pool.query(
        `select t.term, count(c.id)::int as df,
                (select count(*)::int from chunks c2 join files f2 on f2.id = c2.file_id where f2.repository_id = ${repoId}) as n,
                (select coalesce(avg(c3.tokens), 1)::float from chunks c3 join files f3 on f3.id = c3.file_id where f3.repository_id = ${repoId}) as avg
         from unnest($2::text[]) as t(term)
         left join (chunks c join files f on f.id = c.file_id and f.repository_id = ${repoId})
           on c.tsv @@ to_tsquery('simple', t.term)
         group by t.term`,
        [repo.slug, terms],
      ),
    ]);
    const chunks: Chunk[] = cand.rows.map((r) => ({ path: r.path, start: r.start_line, end: r.end_line, text: r.content }));
    const n = stats.rows[0]?.n ?? chunks.length;
    const avg = stats.rows[0]?.avg ?? 1;
    const df = new Map<string, number>(stats.rows.map((r) => [r.term as string, r.df as number]));
    // Fuse the Postgres keyword ranking with the in-memory vector ranking of the stored guide.
    return { engine: "postgres-hybrid", hits: hybridRetrieve(repo, question, k, rankChunks(chunks, question, 30, { n, avg, df })) };
  }

  async kvGet<T>(ns: KvNamespace, key: string): Promise<T | null> {
    const pool = await this.ready;
    const r = await pool.query(`select value from kv where ns = $1 and key = $2`, [ns, key]);
    return r.rowCount ? (r.rows[0].value as T) : null;
  }

  async kvSet<T>(ns: KvNamespace, key: string, value: T | null) {
    const pool = await this.ready;
    if (value === null) await pool.query(`delete from kv where ns = $1 and key = $2`, [ns, key]);
    else
      await pool.query(
        `insert into kv (ns, key, value) values ($1,$2,$3) on conflict (ns, key) do update set value = excluded.value, updated_at = now()`,
        [ns, key, JSON.stringify(value)],
      );
  }

  async saveListing(l: Listing) {
    const pool = await this.ready;
    await pool.query(
      `insert into listings (slug, data, added_at) values ($1,$2,$3)
       on conflict (slug) do update set data = excluded.data, added_at = excluded.added_at`,
      [l.slug, l, l.addedAt],
    );
  }

  async listListings(): Promise<Listing[]> {
    const pool = await this.ready;
    const res = await pool.query(`select data from listings order by added_at desc limit 500`);
    return res.rows.map((r) => r.data as Listing);
  }

  async saveJob(j: Job) {
    const pool = await this.ready;
    await pool.query(
      `insert into index_jobs (id, owner, name, repository_slug, status, stage, progress, message, error, started_at, finished_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       on conflict (id) do update set repository_slug = excluded.repository_slug, status = excluded.status, stage = excluded.stage,
         progress = excluded.progress, message = excluded.message, error = excluded.error, finished_at = excluded.finished_at`,
      [j.id, j.owner, j.name, j.repoSlug ?? null, j.status, j.stage, j.progress, j.message, j.error ?? null, j.startedAt, j.finishedAt ?? null],
    );
  }

  async getJob(id: string) {
    const pool = await this.ready;
    const r = await pool.query(`select * from index_jobs where id = $1`, [id]);
    if (!r.rowCount) return null;
    const x = r.rows[0];
    return settleStaleJob({
      id: x.id,
      owner: x.owner,
      name: x.name,
      status: x.status,
      stage: x.stage,
      progress: x.progress,
      message: x.message,
      error: x.error ?? undefined,
      repoSlug: x.repository_slug ?? undefined,
      startedAt: new Date(x.started_at).toISOString(),
      finishedAt: x.finished_at ? new Date(x.finished_at).toISOString() : undefined,
    } satisfies Job);
  }
}

const g = globalThis as unknown as { __guidehubStore?: Store };

export function getStore(): Store {
  if (!g.__guidehubStore) {
    g.__guidehubStore = process.env.DATABASE_URL
      ? new PgStore(process.env.DATABASE_URL)
      : new FileStore(process.env.GUIDEHUB_DATA_DIR ?? join(process.cwd(), ".data"));
  }
  return g.__guidehubStore;
}
