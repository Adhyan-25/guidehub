"use client";

// Live GitHub data for the open guide. One poller per repo, shared by every component that
// asks for it; polls every minute while the tab is visible and right away when it comes back.

import { useEffect, useState } from "react";
import type { Issue } from "@/lib/contribute";
import type { Repo } from "@/lib/types";
import { STATIC_PREVIEW, useGuide } from "./state";
import { Icon } from "./ui";

/**
 * Polls an import job every 700 ms until it is done or failed. If the job or the server is lost,
 * stops and calls onLost once. Returns the interval, so callers can clear it on unmount.
 */
export function pollJob<J extends { status: string }>(id: string, onUpdate: (job: J) => void, onLost: (message: string) => void) {
  const t = setInterval(async () => {
    try {
      const r = await fetch(`/api/jobs/${id}`, { cache: "no-store" });
      const job = ((await r.json()) as { job?: J }).job;
      if (!job) throw new Error("The import job was lost. Try again.");
      if (job.status === "done" || job.status === "failed") clearInterval(t);
      onUpdate(job);
    } catch (err) {
      clearInterval(t);
      onLost(err instanceof Error ? err.message : "Lost contact with the server.");
    }
  }, 700);
  return t;
}

export interface LiveData {
  fetchedAt: string;
  repo: {
    stars: number;
    forks: number;
    watchers: number;
    openIssues: number;
    pushedAt: string;
    headSha: string;
    defaultBranch: string;
  } | null;
  repoError?: string;
  behind: boolean;
  issues: Issue[];
  issuesError?: string;
  searchUrl: string;
}

export const LIVE_INTERVAL_MS = 60_000;

interface Feed {
  data: LiveData | null;
  error: string | null;
  loading: boolean;
  listeners: Set<() => void>;
  timer?: ReturnType<typeof setInterval>;
  onVis?: () => void;
}

const feeds = new Map<string, Feed>();

async function pull(slug: string, f: Feed) {
  f.loading = true;
  f.listeners.forEach((l) => l());
  try {
    const r = await fetch(`/api/repos/${slug}/live`, { cache: "no-store" });
    const b = (await r.json()) as LiveData & { error?: string };
    if (b.error) throw new Error(b.error);
    f.data = b;
    f.error = null;
  } catch (e) {
    f.error = e instanceof Error ? e.message : "The server could not be reached.";
  } finally {
    f.loading = false;
    f.listeners.forEach((l) => l());
  }
}

function subscribe(slug: string, cb: () => void): () => void {
  let f = feeds.get(slug);
  if (!f) {
    f = { data: null, error: null, loading: false, listeners: new Set() };
    feeds.set(slug, f);
  }
  const feed = f;
  feed.listeners.add(cb);
  if (feed.listeners.size === 1) {
    const due = !feed.data || Date.now() - Date.parse(feed.data.fetchedAt) > LIVE_INTERVAL_MS / 2;
    if (due) void pull(slug, feed);
    feed.timer = setInterval(() => document.visibilityState === "visible" && void pull(slug, feed), LIVE_INTERVAL_MS);
    feed.onVis = () => {
      if (document.visibilityState === "visible" && feed.data && Date.now() - Date.parse(feed.data.fetchedAt) > LIVE_INTERVAL_MS) void pull(slug, feed);
    };
    document.addEventListener("visibilitychange", feed.onVis);
  }
  return () => {
    feed.listeners.delete(cb);
    if (!feed.listeners.size) {
      clearInterval(feed.timer);
      if (feed.onVis) document.removeEventListener("visibilitychange", feed.onVis);
    }
  };
}

/** Live data for a GitHub guide; null fields in the static preview and for samples. */
export function useLive(repo: Repo) {
  const enabled = repo.source === "github" && !STATIC_PREVIEW;
  const [, tick] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    return subscribe(repo.slug, () => tick((n) => n + 1));
  }, [enabled, repo.slug]);
  const f = feeds.get(repo.slug);
  return {
    enabled,
    data: enabled ? (f?.data ?? null) : null,
    error: enabled ? (f?.error ?? null) : null,
    loading: enabled ? (f?.loading ?? true) : false,
    refresh: () => {
      const feed = feeds.get(repo.slug);
      if (feed) void pull(repo.slug, feed);
    },
  };
}

export function ago(iso: string, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h}h ago`;
  return `${Math.round(h / 24)} days ago`;
}

export function compact(n: number): string {
  return n >= 10_000 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);
}

/** "● Live · ★ 38k · 2.9k forks · 120 open · pushed 3h ago" with a stale-guide warning. */
export function LiveBar() {
  const { repo } = useGuide();
  const { enabled, data, error, loading, refresh } = useLive(repo);
  const [, setNow] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setNow((n) => n + 1), 10_000);
    return () => clearInterval(t);
  }, []);
  if (repo.source !== "github") return null;
  if (!enabled)
    return (
      <p className="mt-3 inline-flex items-center gap-2 rounded-full border-2 border-ink bg-card px-3 py-1 text-sm">
        <span className="h-2.5 w-2.5 rounded-full border-2 border-ink bg-cream" /> Snapshot. Live GitHub data needs the running app.
      </p>
    );
  const r = data?.repo;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2" aria-live="polite">
      <span className="inline-flex items-center gap-2 rounded-full border-2 border-ink bg-card px-3 py-1 text-sm">
        <span className={`h-2.5 w-2.5 rounded-full border-2 border-ink ${r ? "bg-mint live-dot" : error ? "bg-rose" : "bg-cream"}`} />
        <span className="font-semibold">{r ? "Live" : error ? "Offline" : "Connecting…"}</span>
        {r && (
          <>
            <span>★ {compact(r.stars)}</span>
            <span>· {compact(r.forks)} forks</span>
            <span>· {compact(r.openIssues)} open issues & PRs</span>
            <span className="text-muted">· pushed {ago(r.pushedAt)}</span>
          </>
        )}
        {!r && (error || data?.repoError) && <span className="text-muted">{error ?? data?.repoError}</span>}
      </span>
      <button onClick={refresh} disabled={loading} className="inline-flex items-center gap-1 rounded-full border-2 border-ink bg-card px-2.5 py-1 text-xs font-semibold hover:bg-sun-soft disabled:opacity-60">
        <Icon name="refresh" size={13} className={loading ? "animate-spin" : ""} />
        {data ? `updated ${ago(data.fetchedAt)}` : "refresh"}
      </button>
      {data?.behind && r && (
        <span className="tag bg-sun" title={`GitHub ${r.defaultBranch} is at ${r.headSha.slice(0, 7)}; this guide is for ${repo.commitSha.slice(0, 7)}.`}>
          New commits since this guide. Overview → Check for updates rebuilds it.
        </span>
      )}
    </div>
  );
}
