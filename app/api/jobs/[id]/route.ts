import { getStore } from "@/lib/store";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const job = await getStore().getJob(id);
  return job ? Response.json({ job }) : Response.json({ error: "Job not found." }, { status: 404 });
}
