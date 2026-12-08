// Imports keep running after the response (see startImport); give them time to finish.
export const maxDuration = 300;

import { addUserGuide, getSession, guideOwner } from "@/lib/auth";
import { withGitHubToken } from "@/lib/import/github";
import { startImport } from "@/lib/import/run";
import { limited, tooMany } from "@/lib/ratelimit";

export async function POST(req: Request) {
  if (limited(req, "import", 10, 3_600_000)) return tooMany("imports");
  let url = "";
  try {
    const body = (await req.json()) as { url?: unknown };
    url = typeof body.url === "string" ? body.url.slice(0, 300) : "";
  } catch {
    return Response.json({ error: "Send JSON: { url }" }, { status: 400 });
  }
  // The guide lands in this person's own list (GitHub account, or this browser when signed out).
  // Signed in, the import also uses their GitHub token.
  const session = await getSession(req);
  const owner = await guideOwner(req, true);
  const { job, error, status } = await withGitHubToken(session?.token, () =>
    startImport(url, { onDone: owner.key ? (slug) => addUserGuide(owner.key!, slug) : undefined }),
  );
  const res = Response.json(job ? { job } : { error }, { status });
  if (owner.setCookie) res.headers.append("Set-Cookie", owner.setCookie);
  return res;
}
