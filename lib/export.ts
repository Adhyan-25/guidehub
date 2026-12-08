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

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** A standalone, print-ready HTML page of the guide: cover, contents, tables. Printed to PDF by the browser. */
export function guideToPrintHtml(repo: Repo): string {
  const full = `${repo.owner}/${repo.name}`;
  const base = `https://github.com/${repo.owner}/${repo.name}/blob/${repo.commitSha}/`;
  const file = (p: string) => `<a class="mono" href="${esc(base + p.split("/").map(encodeURIComponent).join("/"))}">${esc(p)}</a>`;
  const minutes = repo.readingPath.reduce((a, s) => a + s.minutes, 0);
  const spots = findHelpSpots(repo).slice(0, 20);
  const built = new Date(repo.analyzedAt).toLocaleDateString("en", { month: "long", day: "numeric", year: "numeric" });
  const table = (head: string[], rows: string[][]) =>
    `<table><thead><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table>`;

  const sections: [string, string, string][] = [];
  const add = (id: string, title: string, body: string, when = true) => when && sections.push([id, title, body]);
  add("about", "What it is", `<p>${esc(repo.summary || repo.description)}</p>`, !!(repo.summary || repo.description));
  add("setup", "Setup", table(["Step", "Command"], repo.setup.map((s) => [esc(s.label), `<code>${esc(s.command)}</code>`])), repo.setup.length > 0);
  add("entry", "Entry points", table(["File", "Role"], repo.entryPoints.map((e) => [file(e.path), esc(e.role)])), repo.entryPoints.length > 0);
  add(
    "path",
    `Reading path <span class="sub">about ${minutes} min</span>`,
    table(["#", "File", "Min", "What it teaches"], repo.readingPath.map((s, i) => [`<b>${i + 1}</b>`, file(s.path), String(s.minutes), esc(s.teaches)])),
    repo.readingPath.length > 0,
  );
  add(
    "arch",
    "Architecture",
    table(
      ["Module", "What it does", "Key files"],
      repo.modules.map((m) => [`<b>${esc(m.name)}</b>${m.dependsOn.length ? `<div class="dim">uses ${esc(m.dependsOn.join(", "))}</div>` : ""}`, esc(m.summary), m.paths.slice(0, 4).map(file).join("<br>")]),
    ),
    repo.modules.length > 0,
  );
  add(
    "help",
    "Where to help",
    table(["Kind", "What", "Where", "Effort"], spots.map((h) => [`<span class="tag t-${h.kind}">${h.kind}</span>`, `<b>${esc(h.title)}</b><div class="dim">${esc(h.detail)}</div>`, h.cite ? `${file(h.cite.path)}<span class="dim">:${h.cite.start}</span>` : "—", esc(h.effort)])),
    spots.length > 0,
  );
  add("open", "Open questions", `<ul>${repo.unknowns.map((u) => `<li>${esc(u)}</li>`).join("")}</ul>`, repo.unknowns.length > 0);

  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(full)} · GuideHub guide</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Alfa+Slab+One&family=Inter:wght@400;600;700&family=JetBrains+Mono:wght@400;600&family=Zilla+Slab:wght@600;700&display=swap">
<style>
@page { size: A4; margin: 16mm 15mm 18mm; @bottom-left { content: "${esc(full)} · GuideHub"; font: 8pt Inter, sans-serif; color: #6b6676; } @bottom-right { content: counter(page) " / " counter(pages); font: 8pt Inter, sans-serif; color: #6b6676; } }
* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin: 0; font: 9.5pt/1.5 Inter, system-ui, sans-serif; color: #23212e; }
h1, h2 { font-family: "Zilla Slab", Georgia, serif; font-weight: 700; margin: 0; }
a { color: inherit; text-decoration: none; }
.mono, code { font-family: "JetBrains Mono", ui-monospace, monospace; font-size: 8.3pt; }
code { background: #f8ecd4; border: 1px solid #e3d5b8; border-radius: 4px; padding: 1px 5px; white-space: pre-wrap; word-break: break-word; }
.cover { border: 2pt solid #23212e; border-radius: 14pt; box-shadow: 4pt 4pt 0 #23212e; background: #fcf4e4; padding: 18pt 20pt; margin: 0 4pt 18pt 0; }
.brand { font-family: "Alfa Slab One", serif; font-size: 11pt; } .brand i { color: #f9c440; font-style: normal; }
.cover h1 { font-size: 28pt; line-height: 1.05; margin: 10pt 0 6pt; } .cover h1 span { color: #6b6676; font-weight: 600; }
.cover p { margin: 0 0 10pt; font-size: 11pt; max-width: 60ch; }
.chips { display: flex; flex-wrap: wrap; gap: 4pt; margin-bottom: 12pt; }
.chip { border: 1pt solid #23212e; border-radius: 99pt; padding: 1pt 7pt; font-size: 8pt; font-weight: 600; background: #fde7a6; }
.stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6pt; }
.stat { border: 1.2pt solid #23212e; border-radius: 8pt; background: #fffaf0; padding: 5pt 8pt; } .stat b { display: block; font: 700 15pt "Zilla Slab", serif; } .stat span { font-size: 7.5pt; color: #6b6676; text-transform: uppercase; letter-spacing: .04em; }
.meta { margin-top: 10pt; font-size: 8pt; color: #6b6676; }
.toc { margin: 0 0 16pt; } .toc h2 { font-size: 13pt; margin-bottom: 4pt; }
.toc ol { margin: 0; padding-left: 16pt; columns: 2; } .toc li { margin: 0 0 2pt; } .toc .sub { display: none; }
section { margin-top: 16pt; } section h2 { font-size: 15pt; padding-bottom: 3pt; margin-bottom: 7pt; border-bottom: 2pt solid #23212e; break-after: avoid; }
section h2::before { content: ""; display: inline-block; width: 9pt; height: 9pt; margin-right: 6pt; border: 1.2pt solid #23212e; border-radius: 2pt; background: #f9c440; }
.sub { font: 600 8.5pt Inter, sans-serif; color: #6b6676; margin-left: 6pt; }
table { width: 100%; border-collapse: collapse; } thead { display: table-header-group; }
th { text-align: left; font-size: 7.5pt; text-transform: uppercase; letter-spacing: .05em; color: #6b6676; padding: 3pt 6pt; border-bottom: 1.2pt solid #23212e; }
td { padding: 5pt 6pt; vertical-align: top; border-bottom: 0.6pt solid #e3d5b8; } tr { break-inside: avoid; } tbody tr:nth-child(even) td { background: #fdf8ee; }
.dim { color: #6b6676; font-size: 8.3pt; } p, ul { margin: 0; } li { margin: 2pt 0; }
.tag { display: inline-block; border: 1pt solid #23212e; border-radius: 99pt; padding: 0 6pt; font-size: 7.5pt; font-weight: 600; }
.t-todo { background: #fde7a6; } .t-tests { background: #9fd6c6; } .t-docs { background: #c3b3f2; } .t-project { background: #f6b8c8; }
footer { margin-top: 20pt; font-size: 8pt; color: #6b6676; }
@media screen { body { max-width: 210mm; margin: 0 auto; padding: 16mm 15mm; } }
</style></head><body>
<header class="cover">
<div class="brand">GuideHub<i>.</i> <span class="dim">onboarding guide</span></div>
<h1><span>${esc(repo.owner)}/</span>${esc(repo.name)}</h1>
${repo.description ? `<p>${esc(repo.description)}</p>` : ""}
<div class="chips">${repo.stack.slice(0, 8).map((s) => `<span class="chip">${esc(s)}</span>`).join("")}</div>
<div class="stats">
<div class="stat"><b>${repo.files.length.toLocaleString("en")}</b><span>files indexed</span></div>
<div class="stat"><b>${repo.readingPath.length}</b><span>reading steps</span></div>
<div class="stat"><b>${minutes} min</b><span>reading time</span></div>
<div class="stat"><b>${findHelpSpots(repo).length}</b><span>help spots</span></div>
</div>
<div class="meta">github.com/${esc(full)} · commit <span class="mono">${esc(repo.commitSha.slice(0, 7))}</span> · built ${esc(built)}</div>
</header>
<nav class="toc"><h2>Contents</h2><ol>${sections.map(([id, t]) => `<li><a href="#${id}">${t}</a></li>`).join("")}</ol></nav>
${sections.map(([id, t, body]) => `<section id="${id}"><h2>${t}</h2>${body}</section>`).join("\n")}
<footer>Every file link points at commit ${esc(repo.commitSha.slice(0, 7))} on GitHub. Made with GuideHub.</footer>
</body></html>`;
}
