// Imports keep running after the response (see startImport); give them time to finish.
export const maxDuration = 300;

import { addUserGuide, getSession } from "@/lib/auth";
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
  // Signed in: the import uses the user's GitHub token and lands in their "My guides".
  const session = await getSession(req);
  const { job, error, status } = await withGitHubToken(session?.token, () =>
    startImport(url, { onDone: session ? (slug) => addUserGuide(session.user.login, slug) : undefined }),
  );
  return Response.json(job ? { job } : { error }, { status });
}
