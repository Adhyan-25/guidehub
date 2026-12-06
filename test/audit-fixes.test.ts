// Checks for the fixes from the 2026-12-06 audit: rate limits, listings file safety, stale jobs, tar names, import lines.
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { importEdges } from "@/lib/import/analyze";
import { isTestPath } from "@/lib/import/filter";
import { readTar } from "@/lib/import/tar";
import { clientIp, limited } from "@/lib/ratelimit";
import { settleStaleJob, type Job } from "@/lib/store";

const req = (h: Record<string, string>) => new Request("http://x/api", { headers: h });

describe("rate limit", () => {
  it("ignores the caller-set first x-forwarded-for entry", () => {
    expect(clientIp(req({ "x-forwarded-for": "6.6.6.6, 1.2.3.4" }))).toBe("1.2.3.4");
    expect(clientIp(req({ "x-real-ip": "9.9.9.9", "x-forwarded-for": "6.6.6.6" }))).toBe("9.9.9.9");
  });
  it("blocks after max requests per client and bucket", () => {
    const r = req({ "x-real-ip": "10.0.0.1" });
    expect([1, 2, 3].map(() => limited(r, "t", 2, 60_000))).toEqual([false, false, true]);
    expect(limited(r, "other", 2, 60_000)).toBe(false);
    expect(limited(req({ "x-real-ip": "10.0.0.2" }), "t", 2, 60_000)).toBe(false);
  });
});

describe("file store listings", () => {
  it("never wipes listings: concurrent saves both land, an unreadable file throws instead of reading as empty", async () => {
    const dir = mkdtempSync(join(tmpdir(), "gh-store-"));
    process.env.GUIDEHUB_DATA_DIR = dir;
    delete process.env.DATABASE_URL;
    (globalThis as { __guidehubStore?: unknown }).__guidehubStore = undefined;
    const { getStore } = await import("@/lib/store");
    const store = getStore();
    const l = (slug: string) => ({ slug, owner: "o", name: slug, helpWith: "help with docs", tags: ["docs" as const], maintainer: "o", addedAt: new Date().toISOString() });
    await Promise.all([store.saveListing(l("o--a")), store.saveListing(l("o--b")), store.saveListing(l("o--c"))]);
    expect((await store.listListings()).map((x) => x.slug).sort()).toEqual(["o--a", "o--b", "o--c"]);
    writeFileSync(join(dir, "listings.json"), '[{"slug":"o--a"'); // half-written file
    await expect(store.saveListing(l("o--d"))).rejects.toThrow();
    expect(readFileSync(join(dir, "listings.json"), "utf8")).toBe('[{"slug":"o--a"');
    (globalThis as { __guidehubStore?: unknown }).__guidehubStore = undefined;
  });
});

describe("stale jobs", () => {
  const job = (startedAt: string, status: Job["status"] = "running"): Job => ({ id: "j", owner: "o", name: "n", status, stage: "Download", progress: 0.3, message: "", startedAt });
  it("marks a job still running long after its timeout as failed", () => {
    const now = Date.parse("2026-12-06T12:00:00Z");
    expect(settleStaleJob(job("2026-12-06T11:50:00Z"), now).status).toBe("failed");
    expect(settleStaleJob(job("2026-12-06T11:58:00Z"), now).status).toBe("running");
    expect(settleStaleJob(job("2026-12-06T11:00:00Z", "done"), now).status).toBe("done");
  });
});

describe("small import fixes", () => {
  it("keeps file names that contain '..' but drops real traversal", () => {
    const entry = (name: string) => {
      const h = Buffer.alloc(512);
      h.write(name, 0);
      h.write("0000000\0", 124); // size 0
      h.write("0", 156);
      return h;
    };
    const tar = Buffer.concat([entry("root/docs/v1..v2.md"), entry("root/../etc/passwd"), Buffer.alloc(1024)]);
    expect(readTar(tar, { stripFirstDir: true }).map((e) => e.path)).toEqual(["docs/v1..v2.md"]);
  });
  it("gives every import its own line, including Rust's second pass", () => {
    const files = [
      { path: "src/lib.rs", language: "Rust", content: "use crate::c;\nmod a;\nmod b;\n" },
      { path: "src/a.rs", language: "Rust", content: "" },
      { path: "src/b.rs", language: "Rust", content: "" },
      { path: "src/c.rs", language: "Rust", content: "" },
    ];
    const lines = Object.fromEntries(importEdges(files).map((e) => [e.to, e.line]));
    expect(lines).toEqual({ "src/a.rs": 2, "src/b.rs": 3, "src/c.rs": 1 });
  });
  it("uses one test-file rule everywhere", () => {
    for (const p of ["tests/x.py", "pkg/test_utils.py", "e2e/login.ts", "a/foo-test.js", "b.spec.ts", "x_test.go"]) expect(isTestPath(p)).toBe(true);
    for (const p of ["src/testing.ts", "src/latest.ts", "contest/app.py"]) expect(isTestPath(p)).toBe(false);
  });
});
