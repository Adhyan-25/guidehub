import { expect } from "vitest";
import { isValidCitation, resolveCite } from "@/lib/cite";
import type { Repo } from "@/lib/types";

export function assertGrounded(repo: Repo) {
  const paths = new Set(repo.files.map((x) => x.path));
  const refs = [...repo.setup.map((s) => s.cite), ...repo.entryPoints.map((e) => e.cite), ...repo.answers.flatMap((a) => a.cites)];
  for (const r of refs) expect(isValidCitation(repo, resolveCite(repo, r))).toBe(true);
  for (const s of repo.readingPath) expect(paths.has(s.path)).toBe(true);
  for (const m of repo.modules) for (const p of m.paths) expect(paths.has(p)).toBe(true);
  const ids = new Set(repo.modules.map((m) => m.id));
  for (const m of repo.modules) for (const d of m.dependsOn) expect(ids.has(d)).toBe(true);
}
