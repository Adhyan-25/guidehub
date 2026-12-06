import { groundedAnswer } from "@/lib/model/enrich";
import { ModelError } from "@/lib/model";
import { ask } from "@/lib/search";
import { limited, tooMany } from "@/lib/ratelimit";
import { getStore } from "@/lib/store";

export async function POST(req: Request) {
  let slug = "";
  let question = "";
  try {
    const b = (await req.json()) as { slug?: unknown; question?: unknown };
    slug = typeof b.slug === "string" ? b.slug : "";
    question = typeof b.question === "string" ? b.question.trim().slice(0, 500) : "";
  } catch {
    return Response.json({ error: "Send JSON: { slug, question }" }, { status: 400 });
  }
  if (!question) return Response.json({ error: "Ask a question." }, { status: 400 });
  if (limited(req, "ask", 60, 3_600_000)) return tooMany("questions");
  const store = getStore();
  const repo = await store.getRepo(slug);
  if (!repo) return Response.json({ error: "Guide not found." }, { status: 404 });
  try {
    return Response.json({ answer: await groundedAnswer(repo, question, (q, k) => store.search(repo, q, k)) });
  } catch (e) {
    if (!(e instanceof ModelError)) console.error("[ask]", e);
    // The model failed: fall back to retrieval-only, and say why.
    const a = ask(repo, question);
    a.missingEvidence.push(e instanceof ModelError ? e.message : "The model step failed, so this is retrieval only.");
    return Response.json({ answer: a });
  }
}
