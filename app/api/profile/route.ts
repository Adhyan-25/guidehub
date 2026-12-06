import { getSession } from "@/lib/auth";
import { getLive, withGitHubToken } from "@/lib/import/github";
import { EMPTY_PROFILE, cleanProfile, topLanguages, type Profile } from "@/lib/profile";
import { getStore } from "@/lib/store";

/** The signed-in user's contributor profile. First visit: languages are suggested from their own repos. */
export async function GET(req: Request) {
  const s = await getSession(req);
  if (!s) return Response.json({ error: "Sign in to sync your profile." }, { status: 401 });
  const stored = await getStore().kvGet<Profile>("profiles", s.user.login);
  if (stored) return Response.json({ profile: cleanProfile(stored), suggested: false }, { headers: { "Cache-Control": "no-store" } });
  let languages: string[] = [];
  try {
    const repos = await withGitHubToken(s.token, () =>
      getLive<{ language?: string | null; fork?: boolean }[]>(`/users/${encodeURIComponent(s.user.login)}/repos?sort=pushed&per_page=30`, AbortSignal.timeout(8000)),
    );
    languages = topLanguages(repos);
  } catch {
    /* suggestions are optional */
  }
  return Response.json({ profile: { ...EMPTY_PROFILE, languages }, suggested: true }, { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(req: Request) {
  const s = await getSession(req);
  if (!s) return Response.json({ error: "Sign in to sync your profile." }, { status: 401 });
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Send JSON: { languages, saved }" }, { status: 400 });
  }
  const profile = cleanProfile(body);
  await getStore().kvSet("profiles", s.user.login, profile);
  return Response.json({ profile });
}
