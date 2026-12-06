"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { citeLabel, fileLines } from "@/lib/cite";
import type { RepoFile } from "@/lib/types";
import { useGuide } from "../state";
import { Icon, githubUrl } from "../ui";
import { RepoHeader } from "./Overview";

interface Dir {
  name: string;
  path: string;
  dirs: Dir[];
  files: RepoFile[];
}

function buildTree(files: RepoFile[]): Dir {
  const root: Dir = { name: "", path: "", dirs: [], files: [] };
  for (const f of files) {
    const parts = f.path.split("/");
    let cur = root;
    for (const p of parts.slice(0, -1)) {
      let next = cur.dirs.find((d) => d.name === p);
      if (!next) {
        next = { name: p, path: cur.path ? `${cur.path}/${p}` : p, dirs: [], files: [] };
        cur.dirs.push(next);
      }
      cur = next;
    }
    cur.files.push(f);
  }
  return root;
}

export function FilesView() {
  const { repo, selected, openFile, read, toggleRead } = useGuide();
  const [filter, setFilter] = useState("");
  const file = repo.files.find((f) => f.path === selected.path) ?? repo.files[0];
  const range = selected.range && selected.range.path === file.path ? selected.range : undefined;
  const lines = fileLines(file.content);
  const pre = useRef<HTMLDivElement>(null);

  const visible = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return q ? repo.files.filter((f) => f.path.toLowerCase().includes(q) || f.symbols.some((s) => s.toLowerCase().includes(q))) : repo.files;
  }, [repo, filter]);
  const tree = useMemo(() => buildTree(visible), [visible]);

  useEffect(() => {
    if (!range || !pre.current) return;
    const el = pre.current.querySelector<HTMLElement>(`[data-line="${range.start}"]`);
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [range, file.path]);

  return (
    <div>
      <RepoHeader title="File explorer" />
      <div className="mt-6 grid gap-5 xl:grid-cols-[260px_minmax(0,1fr)]">
        <div className="retro h-fit p-3">
          <label className="retro-sm flex h-10 items-center gap-2 px-3 !shadow-none">
            <Icon name="search" size={16} />
            <input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filter files or symbols"
              className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted"
              aria-label="Filter files"
            />
          </label>
          <div className="scroll-thin mt-3 max-h-[52vh] overflow-y-auto pr-1">
            <Tree dir={tree} depth={0} current={file.path} onOpen={(p) => openFile(p)} read={read} />
            {!visible.length && <p className="p-2 text-sm text-muted">No files match.</p>}
          </div>
        </div>

        <div className="min-w-0">
          <div className="retro overflow-hidden">
            <div className="flex flex-wrap items-center gap-3 border-b-[2.5px] border-ink bg-sun-soft px-4 py-3">
              <p className="code min-w-0 basis-full break-all text-[14px] font-semibold">{file.path}</p>
              <span className="tag bg-card">{file.language}</span>
              <span className="tag bg-card">{lines.length} lines</span>
              {repo.source === "github" && (
                <a className="text-sm underline underline-offset-4" href={githubUrl(repo, file.path, range)} target="_blank" rel="noreferrer">
                  View on GitHub
                </a>
              )}
              <button className="btn ml-auto !min-h-[36px] !px-3 !text-sm" onClick={() => toggleRead(file.path)}>
                <Icon name="check" size={15} /> {read.has(file.path) ? "Read" : "Mark read"}
              </button>
            </div>
            <div className="border-b-2 border-dashed border-ink/30 px-4 py-3 text-sm">
              <p>{file.purpose}</p>
              {file.symbols.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {file.symbols.map((s) => (
                    <span key={s} className="tag code bg-lilac !text-[11px]">
                      {s}
                    </span>
                  ))}
                </div>
              )}
              {range && (
                <p className="mt-2 text-xs">
                  Showing cited lines <span className="code font-semibold">{citeLabel(range)}</span>
                </p>
              )}
            </div>
            <div ref={pre} className="scroll-thin code max-h-[62vh] overflow-auto bg-card py-2">
              {lines.map((l, i) => {
                const n = i + 1;
                const hit = range && n >= range.start && n <= range.end;
                return (
                  <div key={n} data-line={n} className={`flex min-w-max ${hit ? "bg-sun-soft" : ""}`}>
                    <span
                      className={`sticky left-0 w-12 shrink-0 select-none border-r-2 pr-3 text-right ${hit ? "border-sun bg-sun font-semibold" : "border-ink/15 bg-card text-muted"}`}
                    >
                      {n}
                    </span>
                    <span className="whitespace-pre pl-4 pr-6">{l || " "}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Tree({ dir, depth, current, onOpen, read }: { dir: Dir; depth: number; current: string; onOpen: (p: string) => void; read: Set<string> }) {
  return (
    <ul>
      {dir.dirs.map((d) => (
        <li key={d.path}>
          <p className="flex items-center gap-1.5 py-1 text-sm font-semibold" style={{ paddingLeft: depth * 14 + 6 }}>
            <Icon name="folder" size={15} /> {d.name}
          </p>
          <Tree dir={d} depth={depth + 1} current={current} onOpen={onOpen} read={read} />
        </li>
      ))}
      {dir.files.map((f) => (
        <li key={f.path}>
          <button
            onClick={() => onOpen(f.path)}
            className={`flex min-h-[34px] w-full items-center gap-1.5 rounded-lg pr-2 text-left text-sm ${f.path === current ? "border-2 border-ink bg-sun-soft font-semibold" : "border-2 border-transparent hover:bg-cream"}`}
            style={{ paddingLeft: depth * 14 + 4 }}
          >
            <Icon name="file" size={15} />
            <span className="truncate">{f.path.split("/").pop()}</span>
            {read.has(f.path) && <Icon name="check" size={13} className="ml-auto shrink-0 text-[#3a8f6e]" />}
          </button>
        </li>
      ))}
    </ul>
  );
}
