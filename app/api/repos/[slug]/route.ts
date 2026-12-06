import { getStore } from "@/lib/store";

export async function GET(_req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  const repo = await getStore().getRepo(slug);
  return repo ? Response.json({ repo }) : Response.json({ error: "Guide not found." }, { status: 404 });
}
