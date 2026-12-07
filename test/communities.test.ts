import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { COMMUNITIES, communitySearchString, mapCommunity } from "@/lib/communities";

describe("communities", () => {
  it("searches new public repos from the community's orgs only", () => {
    const s = communitySearchString(COMMUNITIES.find((c) => c.id === "rust")!, new Date("2026-12-07T00:00:00Z"));
    expect(s).toBe("org:rust-lang org:rust-embedded created:>2026-06-10 archived:false");
  });

  it("finds active GSoC repos by topic, not by org", () => {
    const s = communitySearchString(COMMUNITIES.find((c) => c.id === "gsoc")!, new Date("2026-12-07T00:00:00Z"));
    expect(s).toBe("topic:gsoc pushed:>2026-06-10 archived:false");
  });

  it("has snapshot entries, and maps it with created dates", () => {
    const snap = JSON.parse(readFileSync("data/communities-snapshot.json", "utf8"));
    const saved = COMMUNITIES.filter((c) => snap.communities[c.id]);
    expect(saved.length).toBeGreaterThanOrEqual(10);
    for (const c of saved) {
      const raw = snap.communities[c.id];
      const res = mapCommunity(c, raw);
      expect(res.total).toBeGreaterThanOrEqual(res.repos.length);
      for (const r of res.repos) {
        if (c.search) continue;
        expect(c.orgs.map((o) => o.toLowerCase())).toContain(r.owner.toLowerCase());
        expect(r.createdAt).toMatch(/^2026-/);
      }
    }
  });
});
