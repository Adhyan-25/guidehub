// Each person's guide list is their own: GitHub login when signed in, a visitor cookie when not.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

describe("per-user guide lists", () => {
  it("gives a new visitor an id, keeps lists apart, and moves them into the account on sign-in", async () => {
    process.env.GUIDEHUB_DATA_DIR = mkdtempSync(join(tmpdir(), "gh-"));
    delete process.env.DATABASE_URL;
    delete process.env.GITHUB_CLIENT_ID; // no sign-in: getSession returns null
    const { addUserGuide, claimVisitorGuides, guideOwner, userGuides } = await import("@/lib/auth");

    const fresh = await guideOwner(new Request("https://x.test/"), true);
    expect(fresh.key).toMatch(/^anon:[a-f0-9]{32}$/);
    expect(fresh.setCookie).toMatch(/^gh_vid=[a-f0-9]{32};.*HttpOnly/);
    expect((await guideOwner(new Request("https://x.test/"))).key).toBeNull();

    const vid = fresh.key!.slice(5);
    const req = new Request("https://x.test/", { headers: { cookie: `gh_vid=${vid}` } });
    expect((await guideOwner(req)).key).toBe(`anon:${vid}`);
    expect((await guideOwner(new Request("https://x.test/", { headers: { cookie: "gh_vid=../etc" } }))).key).toBeNull();

    await addUserGuide(`anon:${vid}`, "a--one");
    await addUserGuide("someone-else", "b--two");
    expect(await userGuides(`anon:${vid}`)).toEqual(["a--one"]);

    await addUserGuide("ansy", "c--old");
    await claimVisitorGuides(req, "ansy");
    expect(await userGuides("ansy")).toEqual(["a--one", "c--old"]);
    expect(await userGuides(`anon:${vid}`)).toEqual([]);
    expect(await userGuides("someone-else")).toEqual(["b--two"]);
  });
});
