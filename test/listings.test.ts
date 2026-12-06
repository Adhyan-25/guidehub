import { mkdtempSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { checkListing, type Listing } from "@/lib/listings";

describe("checkListing", () => {
  const ok = { url: "https://github.com/acme/widget", helpWith: "Tests for the parser please", tags: ["tests"], maintainer: "@acme-dev" };
  it("accepts a valid listing and normalizes it", () => {
    const c = checkListing({ ...ok, tags: ["tests", "tests", "nonsense"] });
    expect(c).toEqual({ ok: true, owner: "acme", name: "widget", helpWith: "Tests for the parser please", tags: ["tests"], maintainer: "acme-dev" });
  });
  it.each([
    [{ url: "https://gitlab.com/a/b" }, /github/i],
    [{ helpWith: "help" }, /at least 10/],
    [{ helpWith: "x".repeat(401) }, /under 400/],
    [{ tags: [] }, /at least one/],
    [{ maintainer: "bad name!" }, /username/],
  ])("rejects %o", (patch, msg) => {
    const c = checkListing({ ...ok, ...patch });
    expect(c.ok).toBe(false);
    if (!c.ok) expect(c.error).toMatch(msg);
  });
});

describe("file store listings", () => {
  it("saves, replaces by slug and lists newest first", async () => {
    process.env.GUIDEHUB_DATA_DIR = mkdtempSync(join(tmpdir(), "gh-"));
    delete process.env.DATABASE_URL;
    const { getStore } = await import("@/lib/store");
    const s = getStore();
    const base: Listing = { slug: "a--x", owner: "a", name: "x", helpWith: "docs please!!", tags: ["docs"], maintainer: "a", addedAt: "2026-01-01T00:00:00Z" };
    await s.saveListing(base);
    await s.saveListing({ ...base, slug: "b--y", name: "y", addedAt: "2026-02-01T00:00:00Z" });
    await s.saveListing({ ...base, helpWith: "updated text", addedAt: "2026-03-01T00:00:00Z" });
    const all = await s.listListings();
    expect(all.map((l) => [l.slug, l.helpWith])).toEqual([
      ["a--x", "updated text"],
      ["b--y", "docs please!!"],
    ]);
  });
});

describe("live GitHub data uses ETags", () => {
  let hits = 0;
  let notModified = 0;
  const server = createServer((req, res) => {
    hits++;
    if (req.headers["if-none-match"] === '"v1"') {
      notModified++;
      res.writeHead(304, { ETag: '"v1"' });
      return res.end();
    }
    res.writeHead(200, { "Content-Type": "application/json", ETag: '"v1"' });
    res.end(JSON.stringify({ n: 1 }));
  });
  afterAll(() => server.close());

  it("serves fresh answers from memory, then revalidates with If-None-Match", async () => {
    await new Promise<void>((r) => server.listen(0, r));
    process.env.GITHUB_API_URL = `http://localhost:${(server.address() as AddressInfo).port}`;
    const { getLive } = await import("@/lib/import/github");
    const sig = AbortSignal.timeout(5000);
    expect(await getLive("/x", sig)).toEqual({ n: 1 });
    expect(await getLive("/x", sig)).toEqual({ n: 1 }); // within 20s: no request
    expect(hits).toBe(1);
    const realNow = Date.now;
    Date.now = () => realNow() + 60_000;
    try {
      expect(await getLive("/x", sig)).toEqual({ n: 1 });
    } finally {
      Date.now = realNow;
    }
    expect(hits).toBe(2);
    expect(notModified).toBe(1);
  });
});
