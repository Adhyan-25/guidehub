"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { importEdges } from "@/lib/import/analyze";
import type { Module, Repo } from "@/lib/types";
import { useGuide } from "../state";
import { CiteLink, ConfidenceTag, SectionTitle } from "../ui";
import { RepoHeader } from "./Overview";

const FILL = ["#f6b8c8", "#8fa6f5", "#9fd6c6", "#f9c440", "#c3b3f2", "#fde7a6"];

/** Layer = longest dependency chain below a module; modules with no deps sit at the bottom. */
export function layerModules(mods: Module[]): Module[][] {
  if (!mods.length) return [];
  const memo = new Map<string, number>();
  const byId = new Map(mods.map((m) => [m.id, m]));
  const depth = (id: string, seen = new Set<string>()): number => {
    if (memo.has(id)) return memo.get(id)!;
    if (seen.has(id)) return 0; // cycle guard
    seen.add(id);
    const m = byId.get(id)!;
    const d = m.dependsOn.length ? 1 + Math.max(...m.dependsOn.map((x) => depth(x, seen))) : 0;
    memo.set(id, d);
    return d;
  };
  const max = Math.max(...mods.map((m) => depth(m.id)));
  return Array.from({ length: max + 1 }, (_, i) => mods.filter((m) => depth(m.id) === max - i));
}

export interface ModuleLink {
  from: string;
  to: string;
  /** Import statements behind this arrow: file, line, imported file. */
  imports: { path: string; line: number; target: string }[];
}

/** File import edges for a guide: saved at import, or computed from the files (samples, older guides). */
export function fileEdges(repo: Repo): { from: string; to: string; line: number }[] {
  if (repo.graph) return repo.graph.edges;
  const goMod = repo.files.find((f) => f.path === "go.mod")?.content.match(/^module\s+(\S+)/m)?.[1] ?? null;
  return importEdges(repo.files.map((f) => ({ path: f.path, language: f.language, content: f.content })), goMod);
}

/** Roll file edges up to module → module links (with every import that makes up each link). */
function moduleLinks(modules: Module[], edges: ReturnType<typeof fileEdges>): ModuleLink[] {
  const modOf = new Map<string, string>();
  for (const m of modules) for (const p of m.paths) modOf.set(p, m.id);
  const links = new Map<string, ModuleLink>();
  for (const e of edges) {
    const a = modOf.get(e.from);
    const b = modOf.get(e.to);
    if (!a || !b || a === b) continue;
    const k = `${a}>${b}`;
    if (!links.has(k)) links.set(k, { from: a, to: b, imports: [] });
    links.get(k)!.imports.push({ path: e.from, line: e.line, target: e.to });
  }
  return [...links.values()];
}

export function ArchitectureView() {
  const { repo, openFile } = useGuide();
  const imports = useMemo(() => fileEdges(repo), [repo]);
  const links = moduleLinks(repo.modules, imports);
  // Arrows follow real import lines when there are any; otherwise the module list's own dependsOn.
  const mods = links.length ? repo.modules.map((m) => ({ ...m, dependsOn: links.filter((l) => l.from === m.id).map((l) => l.to) })) : repo.modules;
  const layers = layerModules(mods);
  const [selected, setSelected] = useState<string | null>(null);
  const countOf = (a: string, b: string) => links.find((l) => l.from === a && l.to === b)?.imports.length ?? 0;
  const hubs = (() => {
    const n = new Map<string, number>();
    for (const e of imports) n.set(e.to, (n.get(e.to) ?? 0) + 1);
    return [...n.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  })();
  const wrap = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState<{ d: string; key: string; mx: number; my: number; n: number }[]>([]);
  const [hover, setHover] = useState<string | null>(null);
  const colorOf = (id: string) => FILL[repo.modules.findIndex((m) => m.id === id) % FILL.length];

  const measure = useCallback(() => {
    const root = wrap.current;
    if (!root) return;
    const box = root.getBoundingClientRect();
    const pos = (id: string) => root.querySelector<HTMLElement>(`[data-mod="${id}"]`)?.getBoundingClientRect();
    const out: { d: string; key: string; mx: number; my: number; n: number }[] = [];
    for (const m of mods)
      for (const dep of m.dependsOn) {
        const a = pos(m.id);
        const b = pos(dep);
        if (!a || !b) continue;
        const x1 = a.left + a.width / 2 - box.left;
        const y1 = a.bottom - box.top;
        const x2 = b.left + b.width / 2 - box.left;
        const y2 = b.top - box.top;
        const my = (y1 + y2) / 2;
        out.push({ key: `${m.id}>${dep}`, d: `M${x1},${y1} C${x1},${my} ${x2},${my} ${x2},${y2 - 6}`, mx: (x1 + x2) / 2, my, n: countOf(m.id, dep) });
      }
    setEdges(out);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repo]);

  useLayoutEffect(measure, [measure]);
  useEffect(() => {
    const ro = new ResizeObserver(measure);
    if (wrap.current) ro.observe(wrap.current);
    document.fonts?.ready.then(measure);
    return () => ro.disconnect();
  }, [measure]);

  return (
    <div>
      <RepoHeader title="Architecture map" />
      <p className="mt-2 max-w-[62ch] text-[15px]">
        Modules grouped from folders, linked by real import statements. Arrows point from a module to what it uses; the number is how many imports.
        Click a module to see exactly which lines create each link.
      </p>

      <div ref={wrap} className="retro relative mt-6 overflow-hidden !bg-cream p-4 sm:p-6">
        <svg className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
          <defs>
            <marker id="arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" fill="var(--color-ink)" />
            </marker>
          </defs>
          {edges.map((e) => {
            const focus = hover ?? selected;
            const on = !focus || e.key.split(">").includes(focus);
            return (
              <g key={e.key} opacity={on ? 1 : 0.3}>
                <path
                  d={e.d}
                  fill="none"
                  stroke="var(--color-ink)"
                  strokeWidth={on ? Math.min(6, 2 + Math.log2(1 + e.n)) : 1.5}
                  strokeDasharray={on ? undefined : "4 5"}
                  markerEnd="url(#arrow)"
                />
                {e.n > 0 && on && (
                  <g transform={`translate(${e.mx},${e.my})`}>
                    <circle r="11" fill="var(--color-card)" stroke="var(--color-ink)" strokeWidth="2" />
                    <text textAnchor="middle" dy="4" fontSize="11" fontWeight="700" fill="var(--color-ink)">
                      {e.n}
                    </text>
                  </g>
                )}
              </g>
            );
          })}
        </svg>
        <div className="relative flex flex-col gap-12">
          {layers.map((row, i) => (
            <div key={i} className="flex flex-wrap justify-center gap-4 sm:gap-6">
              {row.map((m) => (
                <button
                  key={m.id}
                  data-mod={m.id}
                  onMouseEnter={() => setHover(m.id)}
                  onMouseLeave={() => setHover(null)}
                  onFocus={() => setHover(m.id)}
                  onBlur={() => setHover(null)}
                  onClick={() => setSelected(selected === m.id ? null : m.id)}
                  aria-pressed={selected === m.id}
                  className={`retro lift w-[150px] px-3 py-2.5 text-left sm:w-[180px] ${selected === m.id ? "ring-4 ring-ink/30" : ""}`}
                  style={{ background: colorOf(m.id) }}
                >
                  <p className="font-display text-[1.05rem] leading-tight">{m.name}</p>
                  <p className="mt-0.5 text-xs">{m.paths.length} file{m.paths.length > 1 ? "s" : ""}</p>
                </button>
              ))}
            </div>
          ))}
        </div>
      </div>

      {selected && <ModuleLinks id={selected} links={links} onClose={() => setSelected(null)} onOpen={openFile} />}

      {hubs.length > 0 && (
        <>
          <SectionTitle>Most imported files</SectionTitle>
          <p className="-mt-1 mb-3 text-sm text-muted">The files the rest of the code leans on. Good places to read early.</p>
          <ol className="grid gap-2 sm:grid-cols-2">
            {hubs.map(([p, n], i) => (
              <li key={p} className="retro-sm flex items-center gap-3 px-3 py-2">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full border-2 border-ink bg-sun text-xs font-bold">{i + 1}</span>
                <button onClick={() => openFile(p)} className="code min-w-0 flex-1 truncate text-left text-[13px] underline-offset-4 hover:underline">
                  {p}
                </button>
                <span className="shrink-0 text-xs">imported by {n}</span>
              </li>
            ))}
          </ol>
        </>
      )}

      <SectionTitle>Modules</SectionTitle>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {repo.modules.map((m) => (
          <div key={m.id} className="retro overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b-[2.5px] border-ink px-4 py-2.5" style={{ background: colorOf(m.id) }}>
              <p className="font-display text-lg">{m.name}</p>
              <ConfidenceTag level={m.evidence} />
            </div>
            <div className="p-4">
              <p className="text-[15px]">{m.summary}</p>
              <ul className="mt-2 space-y-1">
                {m.paths.slice(0, 12).map((p) => (
                  <li key={p}>
                    <button onClick={() => openFile(p)} className="code text-[13px] underline-offset-4 hover:underline">
                      {p}
                    </button>
                  </li>
                ))}
              </ul>
              {m.paths.length > 12 && <p className="mt-1 text-xs text-muted">and {m.paths.length - 12} more</p>}
              {(() => {
                const uses = links.filter((l) => l.from === m.id);
                const usedBy = links.filter((l) => l.to === m.id);
                const name = (id: string) => repo.modules.find((x) => x.id === id)?.name ?? id;
                return (
                  <>
                    {uses.length > 0 && <p className="mt-2 text-xs text-muted">Uses: {uses.map((l) => `${name(l.to)} (${l.imports.length})`).join(", ")}</p>}
                    {usedBy.length > 0 && <p className="mt-1 text-xs text-muted">Used by: {usedBy.map((l) => `${name(l.from)} (${l.imports.length})`).join(", ")}</p>}
                    {!uses.length && !usedBy.length && m.dependsOn.length > 0 && (
                      <p className="mt-2 text-xs text-muted">Uses: {m.dependsOn.map(name).join(", ")}</p>
                    )}
                  </>
                );
              })()}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function ModuleLinks({ id, links, onClose, onOpen }: { id: string; links: ModuleLink[]; onClose: () => void; onOpen: (p: string) => void }) {
  const { repo } = useGuide();
  const m = repo.modules.find((x) => x.id === id);
  if (!m) return null;
  const name = (x: string) => repo.modules.find((y) => y.id === x)?.name ?? x;
  const out = links.filter((l) => l.from === id);
  const inc = links.filter((l) => l.to === id);
  const List = ({ items, dir }: { items: ModuleLink[]; dir: "uses" | "usedBy" }) =>
    items.length ? (
      <div className="space-y-3">
        {items.map((l) => (
          <div key={`${l.from}>${l.to}`}>
            <p className="text-sm font-semibold">
              {dir === "uses" ? `→ ${name(l.to)}` : `← ${name(l.from)}`} <span className="font-normal text-muted">· {l.imports.length} import{l.imports.length === 1 ? "" : "s"}</span>
            </p>
            <ul className="mt-1 space-y-1">
              {l.imports.slice(0, 6).map((i) => (
                <li key={`${i.path}:${i.line}`} className="flex flex-wrap items-center gap-2 text-xs">
                  <CiteLink c={{ path: i.path, start: i.line, end: i.line }} />
                  <span className="text-muted">imports</span>
                  <span className="code">{i.target}</span>
                </li>
              ))}
              {l.imports.length > 6 && <li className="text-xs text-muted">and {l.imports.length - 6} more</li>}
            </ul>
          </div>
        ))}
      </div>
    ) : (
      <p className="text-sm text-muted">None found in static imports.</p>
    );
  return (
    <section className="retro mt-5 p-5" aria-live="polite">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="font-display flex-1 text-xl">{m.name}</h2>
        <button className="btn !min-h-[36px] !text-sm" onClick={() => onOpen(m.paths[0])}>
          Open first file
        </button>
        <button className="text-sm underline underline-offset-2" onClick={onClose}>
          Close
        </button>
      </div>
      <div className="mt-4 grid gap-6 md:grid-cols-2">
        <div>
          <h3 className="mb-2 text-sm font-bold uppercase tracking-wide">Uses</h3>
          <List items={out} dir="uses" />
        </div>
        <div>
          <h3 className="mb-2 text-sm font-bold uppercase tracking-wide">Used by</h3>
          <List items={inc} dir="usedBy" />
        </div>
      </div>
    </section>
  );
}
