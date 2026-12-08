// A guide as plain Markdown, for the "Download Markdown" button.

import { findHelpSpots } from "./contribute";
import type { Repo } from "./types";

export function guideToMarkdown(repo: Repo): string {
  const base = `https://github.com/${repo.owner}/${repo.name}/blob/${repo.commitSha}/`;
  const file = (p: string) => `[\`${p}\`](${base}${p.split("/").map(encodeURIComponent).join("/")})`;
  const out: string[] = [`# ${repo.owner}/${repo.name}`, ""];
  if (repo.description) out.push(`> ${repo.description}`, "");
  out.push(`Commit \`${repo.commitSha.slice(0, 7)}\` · guide built ${repo.analyzedAt.slice(0, 10)}`, "");
  if (repo.summary) out.push("## What it is", "", repo.summary, "");
  if (repo.stack.length) out.push("## Stack", "", repo.stack.join(", "), "");
  if (repo.setup.length) {
    out.push("## Setup", "");
    for (const s of repo.setup) out.push(`- ${s.label}`, "", "  ```sh", `  ${s.command}`, "  ```", "");
  }
  if (repo.entryPoints.length) {
    out.push("## Entry points", "");
    for (const e of repo.entryPoints) out.push(`- ${file(e.path)}: ${e.role}`);
    out.push("");
  }
  if (repo.readingPath.length) {
    const mins = repo.readingPath.reduce((a, s) => a + s.minutes, 0);
    out.push(`## Reading path (about ${mins} min)`, "");
    repo.readingPath.forEach((s, i) => out.push(`${i + 1}. ${file(s.path)} (${s.minutes} min): ${s.teaches}`));
    out.push("");
  }
  if (repo.modules.length) {
    out.push("## Modules", "");
    for (const m of repo.modules) out.push(`### ${m.name}`, "", m.summary, "", ...m.paths.slice(0, 8).map((p) => `- ${file(p)}`), "");
  }
  const spots = findHelpSpots(repo);
  if (spots.length) {
    out.push("## Where to help", "");
    for (const h of spots.slice(0, 15)) out.push(`- **${h.title}**${h.cite ? ` (${file(h.cite.path)})` : ""}: ${h.detail}`);
    out.push("");
  }
  if (repo.unknowns.length) out.push("## Open questions", "", ...repo.unknowns.map((u) => `- ${u}`), "");
  out.push("---", "", "Made with GuideHub.", "");
  return out.join("\n");
}
