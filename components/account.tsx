"use client";

// Signed-in user (GitHub) and contributor profile, shared by every component through small module stores.

import { useEffect, useState } from "react";
import { EMPTY_PROFILE, cleanProfile, issueKey, type IssueStatus, type Profile, type SavedIssue } from "@/lib/profile";
import { STATIC_PREVIEW } from "./state";
import { Icon, UserAvatar } from "./ui";

export interface User {
  id: number;
  login: string;
  name: string;
  avatarUrl: string;
}

type Listener = () => void;

// ---------- auth ----------

const auth: { loaded: boolean; enabled: boolean; user: User | null; listeners: Set<Listener>; started: boolean } = {
  loaded: STATIC_PREVIEW,
  enabled: false,
  user: null,
  listeners: new Set(),
  started: false,
};

function loadAuth() {
  if (auth.started || STATIC_PREVIEW) return;
  auth.started = true;
  fetch("/api/auth/me", { cache: "no-store" })
    .then((r) => r.json())
    .then((b: { enabled?: boolean; user?: User | null }) => Object.assign(auth, { enabled: !!b.enabled, user: b.user ?? null }))
    .catch(() => {})
    .finally(() => {
      auth.loaded = true;
      auth.listeners.forEach((l) => l());
      void loadProfile();
    });
}

export function useAuth() {
  const [, tick] = useState(0);
  useEffect(() => {
    const l = () => tick((n) => n + 1);
    auth.listeners.add(l);
    loadAuth();
    return () => void auth.listeners.delete(l);
  }, []);
  return {
    loaded: auth.loaded,
    enabled: auth.enabled,
    user: auth.user,
    signInUrl: (next = "/") => `/api/auth/login?next=${encodeURIComponent(next)}`,
    signOut: async () => {
      await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
      auth.user = null;
      auth.listeners.forEach((l) => l());
      profileStore.profile = readLocal();
      profileStore.listeners.forEach((l) => l());
    },
  };
}

// ---------- profile ----------

const LOCAL = "guidehub:profile";

function readLocal(): Profile {
  if (typeof window === "undefined") return EMPTY_PROFILE;
  try {
    return cleanProfile(JSON.parse(localStorage.getItem(LOCAL) ?? "null"));
  } catch {
    return EMPTY_PROFILE;
  }
}

const profileStore: { profile: Profile; synced: boolean; suggested: boolean; listeners: Set<Listener>; saving?: ReturnType<typeof setTimeout> } = {
  profile: EMPTY_PROFILE,
  synced: false,
  suggested: false,
  listeners: new Set(),
};

async function loadProfile() {
  profileStore.profile = readLocal();
  if (auth.user) {
    try {
      const b = (await (await fetch("/api/profile", { cache: "no-store" })).json()) as { profile?: Profile; suggested?: boolean };
      if (b.profile) {
        // First sign-in: carry over what was saved in this browser.
        const local = readLocal();
        const merged = b.suggested ? { ...local, languages: local.languages.length ? local.languages : b.profile.languages } : b.profile;
        profileStore.profile = cleanProfile(merged);
        profileStore.synced = true;
        profileStore.suggested = !!b.suggested;
        if (b.suggested) persist();
      }
    } catch {
      /* keep local */
    }
  }
  profileStore.listeners.forEach((l) => l());
}

function persist() {
  const p = profileStore.profile;
  if (!auth.user) {
    localStorage.setItem(LOCAL, JSON.stringify(p));
    return;
  }
  clearTimeout(profileStore.saving);
  profileStore.saving = setTimeout(() => {
    void fetch("/api/profile", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(p) }).catch(() => {});
  }, 400);
}

function update(fn: (p: Profile) => Profile) {
  profileStore.profile = cleanProfile(fn(profileStore.profile));
  persist();
  profileStore.listeners.forEach((l) => l());
}

export function useProfile() {
  const [, tick] = useState(0);
  useEffect(() => {
    const l = () => tick((n) => n + 1);
    profileStore.listeners.add(l);
    if (STATIC_PREVIEW || auth.loaded) void loadProfile();
    else loadAuth();
    return () => void profileStore.listeners.delete(l);
  }, []);
  const p = profileStore.profile;
  return {
    profile: p,
    synced: profileStore.synced,
    isSaved: (i: { owner: string; name: string; number: number }) => p.saved.some((s) => issueKey(s) === issueKey(i)),
    toggleSave: (i: Omit<SavedIssue, "status" | "savedAt" | "updatedAt">) =>
      update((x) => {
        const k = issueKey(i);
        if (x.saved.some((s) => issueKey(s) === k)) return { ...x, saved: x.saved.filter((s) => issueKey(s) !== k) };
        const now = new Date().toISOString();
        return { ...x, saved: [{ ...i, status: "saved", savedAt: now, updatedAt: now }, ...x.saved] };
      }),
    setStatus: (k: string, status: IssueStatus) =>
      update((x) => ({ ...x, saved: x.saved.map((s) => (issueKey(s) === k ? { ...s, status, updatedAt: new Date().toISOString() } : s)) })),
    setNote: (k: string, note: string) => update((x) => ({ ...x, saved: x.saved.map((s) => (issueKey(s) === k ? { ...s, note } : s)) })),
    remove: (k: string) => update((x) => ({ ...x, saved: x.saved.filter((s) => issueKey(s) !== k) })),
    setLanguages: (languages: string[]) => update((x) => ({ ...x, languages })),
    setIdentity: (id: { name?: string; avatar?: number }) => update((x) => ({ ...x, ...id })),
  };
}

/** ☆ Save / ★ Saved toggle for an issue. */
export function SaveIssueButton({ issue }: { issue: Omit<SavedIssue, "status" | "savedAt" | "updatedAt"> }) {
  const { isSaved, toggleSave } = useProfile();
  const on = isSaved(issue);
  return (
    <button
      onClick={() => toggleSave(issue)}
      aria-pressed={on}
      className={`inline-flex items-center gap-1 rounded-full border-2 border-ink px-3 py-1 text-sm font-semibold ${on ? "bg-sun shadow-[2px_2px_0_var(--color-ink)]" : "bg-card hover:bg-sun-soft"}`}
      title={on ? "Remove from your profile" : "Save to your profile"}
    >
      {on ? "★ Saved" : "☆ Save"}
    </button>
  );
}

/** Sidebar account block: Sign in with GitHub, or avatar + sign out. */
export function AccountButton({ go }: { go: (v: "profile") => void }) {
  const { loaded, enabled, user, signInUrl, signOut } = useAuth();
  const { profile } = useProfile();
  if (!loaded) return null;
  if (user)
    return (
      <div className="flex items-center gap-2 rounded-full border-[2.5px] border-ink bg-card py-1 pl-1 pr-2">
        <button onClick={() => go("profile")} className="flex min-w-0 flex-1 items-center gap-2 text-left" title="Your contributor profile">
          <UserAvatar src={user.avatarUrl} size={32} className="!shadow-none" />
          <span className="truncate text-sm font-semibold">@{user.login}</span>
        </button>
        <button onClick={() => void signOut()} className="text-xs underline underline-offset-2">
          Sign out
        </button>
      </div>
    );
  const chip = (
    <button onClick={() => go("profile")} className="flex w-full items-center gap-2 rounded-full border-[2.5px] border-ink bg-card py-1 pl-1 pr-3 text-left" title="Your contributor profile">
      <UserAvatar index={profile.avatar} seed={profile.name ?? "guest"} size={32} className="!shadow-none" />
      <span className="truncate text-sm font-semibold">{profile.name || "Set up your profile"}</span>
    </button>
  );
  if (!enabled) return chip;
  return (
    <div className="space-y-2">
      {chip}
      <a href={signInUrl(typeof window !== "undefined" ? window.location.pathname + window.location.hash : "/")} className="btn !min-h-[40px] w-full justify-center !text-sm">
        <Icon name="git" size={16} /> Sign in with GitHub
      </a>
    </div>
  );
}
