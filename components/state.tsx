"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { dayKey } from "@/lib/profile";
import { SAMPLES } from "@/lib/samples";
import type { Citation, Repo } from "@/lib/types";

export const VIEWS = ["home", "overview", "reading", "architecture", "files", "ask", "contribute", "communities", "compare", "explore", "profile"] as const;
export type View = (typeof VIEWS)[number];

/** Summary of a stored (imported) guide, as /api/repos returns it. */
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
  helpCount: number;
}

/** True in the static preview build, where there is no server to import with. */
export const STATIC_PREVIEW = process.env.NEXT_PUBLIC_STATIC_PREVIEW === "1";

interface GuideState {
  repo: Repo;
  imported: RepoSummary[];
  refreshImported: () => Promise<void>;
  loading: boolean;
  view: View;
  go: (v: View) => void;
  selectRepo: (slug: string, view?: View) => Promise<void>;
  openFile: (path: string, range?: Citation) => void;
  selected: { path: string; range?: Citation };
  read: Set<string>;
  readFor: (slug: string) => Set<string>;
  toggleRead: (path: string) => void;
  /** Days (YYYY-MM-DD) on which a file was marked read, for the reading streak. */
  readDays: string[];
  pendingQuestion: string | null;
  askQuestion: (q: string | null) => void;
}

const Ctx = createContext<GuideState | null>(null);

export function useGuide() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useGuide outside provider");
  return v;
}

function store<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage may be unavailable; progress just won't persist */
  }
}

function viewFromHash(): View {
  if (typeof window === "undefined") return "home";
  const h = window.location.hash.slice(1);
  return (VIEWS as readonly string[]).includes(h) ? (h as View) : "home";
}

export function GuideProvider({ children }: { children: ReactNode }) {
  const [slug, setSlug] = useState(SAMPLES[0].slug);
  const [view, setView] = useState<View>("home");
  const [readMap, setReadMap] = useState<Record<string, string[]>>({});
  const [readDays, setReadDays] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const [selected, setSelected] = useState<{ path: string; range?: Citation }>({ path: SAMPLES[0].readingPath[0].path });
  const [pendingQuestion, setPending] = useState<string | null>(null);
  const [imported, setImported] = useState<RepoSummary[]>([]);
  const [loaded, setLoaded] = useState<Record<string, Repo>>({});
  const [loading, setLoading] = useState(false);

  // The static preview ships snapshot guides (real imports, saved ahead of time) under ./guides/.
  const refreshImported = useCallback(async () => {
    try {
      const res = await fetch(STATIC_PREVIEW ? "./guides/index.json" : "/api/repos", { cache: "no-store" });
      if (res.ok) setImported(((await res.json()) as { repos: RepoSummary[] }).repos);
    } catch {
      /* server unreachable: samples still work */
    }
  }, []);

  const loadRepo = useCallback(async (s: string): Promise<Repo | null> => {
    const sample = SAMPLES.find((x) => x.slug === s);
    if (sample) return sample;
    if (!/^[a-z0-9._-]+--[a-z0-9._-]+$/.test(s)) return null;
    setLoading(true);
    try {
      const res = await fetch(STATIC_PREVIEW ? `./guides/${s}.json` : `/api/repos/${encodeURIComponent(s)}`, { cache: "no-store" });
      if (!res.ok) return null;
      const body = (await res.json()) as { repo?: Repo } & Repo;
      const r = body.repo ?? body;
      setLoaded((m) => ({ ...m, [r.slug]: r }));
      return r;
    } catch {
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  // Hydrate from the hash and storage after mount (the server renders "home").
  useEffect(() => {
    // A shared link (?g=owner--name) opens that guide; otherwise reopen the last one.
    const s = new URLSearchParams(window.location.search).get("g") || store("guidehub:repo", SAMPLES[0].slug);
    setReadMap(store("guidehub:read", {}));
    setReadDays(store("guidehub:readDays", []));
    setView(viewFromHash());
    void refreshImported();
    void loadRepo(s).then((r) => {
      const repo = r ?? SAMPLES[0];
      setSlug(repo.slug);
      setSelected({ path: repo.readingPath[0]?.path ?? repo.files[0].path });
      setReady(true);
    });
    const onHash = () => setView(viewFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [refreshImported, loadRepo]);

  const repo = loaded[slug] ?? SAMPLES.find((r) => r.slug === slug) ?? SAMPLES[0];

  // Keep the address bar shareable: it always names the open guide.
  useEffect(() => {
    if (!ready) return; // don't overwrite a shared ?g= before it has loaded
    const u = new URL(window.location.href);
    if (u.searchParams.get("g") === repo.slug) return;
    u.searchParams.set("g", repo.slug);
    window.history.replaceState(window.history.state, "", u);
  }, [repo.slug, ready]);

  const go = useCallback((v: View) => {
    setView(v);
    if (window.location.hash.slice(1) !== v) window.location.hash = v;
    window.scrollTo({ top: 0 });
  }, []);

  const selectRepo = useCallback(
    async (s: string, v: View = "overview") => {
      const r = await loadRepo(s);
      if (!r) return;
      setSlug(r.slug);
      save("guidehub:repo", r.slug);
      setSelected({ path: r.readingPath[0]?.path ?? r.files[0].path });
      go(v);
    },
    [go, loadRepo],
  );

  const openFile = useCallback(
    (path: string, range?: Citation) => {
      setSelected({ path, range });
      go("files");
    },
    [go],
  );

  const toggleRead = useCallback(
    (path: string) => {
      setReadMap((m) => {
        const cur = new Set(m[slug] ?? []);
        if (cur.has(path)) cur.delete(path);
        else {
          cur.add(path);
          setReadDays((d) => {
            const today = dayKey();
            if (d.includes(today)) return d;
            const next = [today, ...d].slice(0, 400);
            save("guidehub:readDays", next);
            return next;
          });
        }
        const next = { ...m, [slug]: [...cur] };
        save("guidehub:read", next);
        return next;
      });
    },
    [slug],
  );

  const value = useMemo<GuideState>(
    () => ({
      repo,
      imported,
      refreshImported,
      loading,
      view,
      go,
      selectRepo,
      openFile,
      selected,
      read: new Set(readMap[repo.slug] ?? []),
      readFor: (s) => new Set(readMap[s] ?? []),
      toggleRead,
      readDays,
      pendingQuestion,
      askQuestion: (q) => {
        setPending(q);
        if (q) go("ask");
      },
    }),
    [repo, imported, refreshImported, loading, view, go, selectRepo, openFile, selected, readMap, toggleRead, readDays, pendingQuestion],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useReadProgress(repo: Repo, read: Set<string>) {
  const done = repo.readingPath.filter((s) => read.has(s.path)).length;
  return { done, total: repo.readingPath.length, next: repo.readingPath.find((s) => !read.has(s.path)) };
}
