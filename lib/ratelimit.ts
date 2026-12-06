// Per-client request limits for the routes that cost money or GitHub quota (import, ask, explore, listings).

const g = globalThis as unknown as { __guidehubHits?: Map<string, number[]> };
const hits: Map<string, number[]> = (g.__guidehubHits ??= new Map());

/**
 * The client address as the proxy saw it: x-real-ip (Vercel, nginx), else the last x-forwarded-for entry,
 * which the nearest proxy appends. The first entry is whatever the caller sent, so it is never used.
 * shortcut: per-process memory and trusts one proxy hop; move to Redis/Postgres when running several instances.
 */
export function clientIp(req: Request): string {
  return req.headers.get("x-real-ip")?.trim() || req.headers.get("x-forwarded-for")?.split(",").pop()?.trim() || "local";
}

/** True when this client already made `max` requests to `bucket` in the last `windowMs`; otherwise counts this one. */
export function limited(req: Request, bucket: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  // Forget idle clients so the map can't grow without bound (every window here is at most an hour).
  if (hits.size > 10_000) for (const [k, ts] of hits) if (now - ts[ts.length - 1] >= 3_600_000) hits.delete(k);
  const key = `${bucket}:${clientIp(req)}`;
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= max) {
    hits.set(key, recent);
    return true;
  }
  hits.set(key, [...recent, now]);
  return false;
}

export const tooMany = (what: string) => Response.json({ error: `Too many ${what} from here. Try again later.` }, { status: 429 });
