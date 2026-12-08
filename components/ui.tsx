"use client";

import type { ReactNode } from "react";
import { citeLabel } from "@/lib/cite";
import type { Citation } from "@/lib/types";
import { useGuide } from "./state";

const ICONS: Record<string, ReactNode> = {
  home: <path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />,
  compass: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M15.5 8.5l-2 5-5 2 2-5z" />
    </>
  ),
  route: (
    <>
      <circle cx="6" cy="19" r="2" />
      <circle cx="18" cy="5" r="2" />
      <path d="M8 19h8a3.5 3.5 0 0 0 0-7H8a3.5 3.5 0 0 1 0-7h8" />
    </>
  ),
  map: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
      <path d="M10 6.5h4.5a2 2 0 0 1 2 2V14" />
    </>
  ),
  folder: <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />,
  chat: <path d="M4 5h16v11H9l-5 4z" />,
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-4-4" />
    </>
  ),
  back: <path d="M15 5l-7 7 7 7" />,
  file: (
    <>
      <path d="M6 3h8l4 4v14H6z" />
      <path d="M14 3v4h4" />
    </>
  ),
  check: <path d="M5 12l5 5 9-10" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  copy: (
    <>
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" />
    </>
  ),
  git: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M3 12h6M15 12h6" />
    </>
  ),
  send: <path d="M4 12l16-8-6 16-2-6z" />,
  plus: <path d="M12 5v14M5 12h14" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  refresh: <path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" />,
  heart: <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />,
  ext: <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />,
};

export function Icon({ name, size = 20, className = "" }: { name: keyof typeof ICONS | string; size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {ICONS[name]}
    </svg>
  );
}

const CHIP_COLORS: Record<string, string> = {
  TypeScript: "#8fa6f5",
  JavaScript: "#f9c440",
  React: "#9fd6c6",
  Express: "#f6b8c8",
  PostgreSQL: "#c3b3f2",
  Vite: "#c3b3f2",
};

export function chipColor(label: string): string {
  if (CHIP_COLORS[label]) return CHIP_COLORS[label];
  const pal = ["#8fa6f5", "#f6b8c8", "#9fd6c6", "#f9c440", "#c3b3f2"];
  let h = 0;
  for (const ch of label) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return pal[h % pal.length];
}

/** Pill chip with a round coloured badge, like the category chips in the style reference. */
export function Chip({ label, active, onClick }: { label: string; active?: boolean; onClick?: () => void }) {
  const C = onClick ? "button" : "span";
  return (
    <C
      onClick={onClick}
      className={`retro-sm inline-flex items-center gap-2 py-1 pl-1 pr-3.5 text-sm font-medium ${onClick ? "lift cursor-pointer" : ""} ${active ? "!bg-sun-soft" : ""}`}
      aria-pressed={onClick ? !!active : undefined}
    >
      <span className="grid h-7 w-7 place-items-center rounded-full border-2 border-ink text-[11px] font-bold" style={{ background: chipColor(label) }}>
        {label.slice(0, 2)}
      </span>
      {label}
    </C>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 mt-7 flex items-end justify-between gap-3 first:mt-0">
      <h2 className="font-display text-[1.35rem] leading-tight">{children}</h2>
      {action}
    </div>
  );
}

export function LinkButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button onClick={onClick} className="text-sm font-medium underline underline-offset-4 hover:text-muted">
      {children}
    </button>
  );
}

export function Progress({ value, color = "var(--color-sky)" }: { value: number; color?: string }) {
  const pct = Number.isFinite(value) ? Math.round(Math.max(0, Math.min(1, value)) * 100) : 0;
  return (
    <div className="h-2.5 w-full overflow-hidden rounded-full border-2 border-ink bg-card" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full" style={{ width: `${pct}%`, background: color }} />
    </div>
  );
}

/**
 * Card art: an abstract "page of code" in the card's colour.
 * Line widths come from a hash of the seed, so every file gets a stable picture.
 */
export function CodeArt({ seed, color, lang, height = 96 }: { seed: string; color: string; lang?: string; height?: number }) {
  let h = 7;
  for (const ch of seed) h = (h * 33 + ch.charCodeAt(0)) >>> 0;
  const rows = Array.from({ length: 6 }, (_, i) => {
    h = (h * 1103515245 + 12345) >>> 0;
    return { indent: (h >> 3) % 3, w: 30 + ((h >> 8) % 55), accent: i % 3 === (h >> 5) % 3 };
  });
  return (
    <div className="relative overflow-hidden border-b-[2.5px] border-ink" style={{ background: color, height }}>
      <div className="absolute -right-6 -top-6 h-24 w-24 rounded-full border-[2.5px] border-ink/80 bg-card/40" />
      <div className="absolute bottom-[-18px] left-[38%] h-14 w-14 rounded-full bg-sun/80" />
      <div className="absolute inset-x-3 top-3 rounded-lg border-2 border-ink bg-card p-2 pt-1.5 shadow-[3px_3px_0_var(--color-ink)]">
        <div className="mb-1.5 flex gap-1">
          <i className="h-1.5 w-1.5 rounded-full bg-rose" />
          <i className="h-1.5 w-1.5 rounded-full bg-sun" />
          <i className="h-1.5 w-1.5 rounded-full bg-mint" />
        </div>
        {rows.slice(0, Math.max(2, Math.floor((height - 40) / 9))).map((r, i) => (
          <div
            key={i}
            className="mb-1 h-[5px] rounded-full"
            style={{ marginLeft: r.indent * 10, width: `${r.w}%`, background: r.accent ? "var(--color-ink)" : "#d9cfbd" }}
          />
        ))}
      </div>
      {lang && <span className="tag absolute bottom-2 left-3 bg-card">{lang}</span>}
    </div>
  );
}

export function Avatar({ text, color, size = 44 }: { text: string; color: string; size?: number }) {
  return (
    <span
      className="grid shrink-0 place-items-center rounded-full border-[2.5px] border-ink font-display"
      style={{ width: size, height: size, background: color, fontSize: size * 0.38 }}
    >
      {text.slice(0, 2).toUpperCase()}
    </span>
  );
}

export function CiteLink({ c }: { c: Citation }) {
  const { openFile } = useGuide();
  return (
    <button
      onClick={() => openFile(c.path, c)}
      className="code inline-flex max-w-full items-center gap-1 break-all rounded-md border-2 border-ink bg-sun-soft px-2 py-0.5 text-left text-[12px] font-semibold hover:bg-sun"
      title="Open the cited lines"
    >
      <Icon name="file" size={13} />
      {citeLabel(c)}
    </button>
  );
}

export function ConfidenceTag({ level }: { level: "high" | "medium" | "low" | "none" | "inspected" | "inferred" }) {
  const map = {
    high: ["#9fd6c6", "High confidence"],
    medium: ["#fde7a6", "Medium confidence"],
    low: ["#f6b8c8", "Low confidence"],
    none: ["#e9e2d4", "No evidence"],
    inspected: ["#9fd6c6", "Inspected"],
    inferred: ["#fde7a6", "Inferred"],
  } as const;
  const [bg, label] = map[level];
  return (
    <span className="tag" style={{ background: bg }}>
      {label}
    </span>
  );
}

/** Link to the analyzed commit on GitHub (never the moving branch), optionally to a line range. */
export function githubUrl(repo: { owner: string; name: string; commitSha: string }, path?: string, c?: { start: number; end: number }) {
  const base = `https://github.com/${repo.owner}/${repo.name}`;
  if (!path) return `${base}/tree/${repo.commitSha}`;
  const enc = path.split("/").map(encodeURIComponent).join("/");
  return `${base}/blob/${repo.commitSha}/${enc}${c ? `#L${c.start}${c.end > c.start ? `-L${c.end}` : ""}` : ""}`;
}

export function shortSha(sha: string) {
  return sha.slice(0, 7);
}

export function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

const AVATAR_BG = ["#f9c440", "#f6b8c8", "#8fa6f5", "#9fd6c6", "#c3b3f2", "#fde7a6"];

/** Retro sticker avatar: a GitHub photo when there is one, else a drawn face (style `index`, or picked from `seed`). */
export function UserAvatar({ src, index, seed = "", size = 64, className = "" }: { src?: string; index?: number; seed?: string; size?: number; className?: string }) {
  const ring = `shrink-0 rounded-full border-ink shadow-[3px_3px_0_var(--color-ink)] ${size >= 48 ? "border-[3px]" : "border-2"} ${className}`;
  if (src)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" width={size} height={size} className={ring} style={{ width: size, height: size }} />;
  let i = index;
  if (i === undefined) {
    let h = 0;
    for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    i = h % 12;
  }
  const extra = i % 4; // 0 plain, 1 cap, 2 glasses, 3 flower
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className={ring} style={{ background: AVATAR_BG[i % 6] }} aria-hidden>
      <g stroke="#23212e" strokeWidth="3" strokeLinecap="round" fill="none">
        {extra === 1 && <path d="M14 24 Q32 4 50 24 Z M46 22 L58 24" fill="#23212e" />}
        {extra === 2 ? (
          <>
            <circle cx="24" cy="30" r="6" fill="#fffaf0" />
            <circle cx="40" cy="30" r="6" fill="#fffaf0" />
            <path d="M30 30 H34" />
          </>
        ) : null}
        <circle cx="24" cy="30" r="2" fill="#23212e" />
        <circle cx="40" cy="30" r="2" fill="#23212e" />
        <path d={i % 3 === 0 ? "M24 42 Q32 49 40 42" : i % 3 === 1 ? "M25 43 H39" : "M24 41 Q32 51 40 41 Z"} fill={i % 3 === 2 ? "#23212e" : "none"} />
        {extra === 3 && <circle cx="48" cy="16" r="5" fill="#f6b8c8" />}
      </g>
      {extra !== 2 && (
        <g fill="#f6b8c8" opacity="0.8">
          <circle cx="17" cy="38" r="3" />
          <circle cx="47" cy="38" r="3" />
        </g>
      )}
    </svg>
  );
}
