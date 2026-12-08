"use client";

// Two guides side by side: size, reading time, where to help, and how far you've read.

import { useState } from "react";
import { findHelpSpots } from "@/lib/contribute";
import { SAMPLES } from "@/lib/samples";
import { RetroSelect } from "../RetroSelect";
import { useGuide, type RepoSummary } from "../state";
import { Chip, Progress } from "../ui";

export function CompareView() {
  const { imported, readFor, selectRepo } = useGuide();
  const guides: RepoSummary[] = [
    ...imported,
    ...SAMPLES.map((r) => ({
      slug: r.slug,
      owner: r.owner,
      name: r.name,
      description: r.description,
      commitSha: r.commitSha,
      analyzedAt: r.analyzedAt,
      color: r.color,
      stack: r.stack,
      fileCount: r.files.length,
      readingMinutes: r.readingPath.reduce((a, s) => a + s.minutes, 0),
      readingPaths: r.readingPath.map((s) => s.path),
      helpCount: findHelpSpots(r).length,
    })),
  ].filter((g, i, all) => all.findIndex((x) => x.slug === g.slug) === i);
  const [left, setLeft] = useState(guides[0]?.slug ?? "");
  const [right, setRight] = useState(guides[1]?.slug ?? guides[0]?.slug ?? "");
  const pair = [left, right].map((s) => guides.find((g) => g.slug === s) ?? guides[0]);
  const options = guides.map((g) => ({ value: g.slug, label: `${g.owner}/${g.name}` }));

  const rows: [string, (g: RepoSummary) => React.ReactNode][] = [
    ["What it is", (g) => g.description || "—"],
    [
      "Stack",
      (g) => (
        <span className="flex flex-wrap gap-1.5">
          {g.stack.slice(0, 5).map((s) => (
            <Chip key={s} label={s} />
          ))}
        </span>
      ),
    ],
    ["Files indexed", (g) => g.fileCount.toLocaleString()],
    ["Reading path", (g) => `${g.readingPaths.length} files · about ${g.readingMinutes} min`],
    ["Help spots", (g) => `${g.helpCount} places that could use help`],
    ["Guide built", (g) => new Date(g.analyzedAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })],
    [
      "Your progress",
      (g) => {
        const done = g.readingPaths.filter((p) => readFor(g.slug).has(p)).length;
        return (
          <span className="flex items-center gap-2">
            <Progress value={g.readingPaths.length ? done / g.readingPaths.length : 0} color="var(--color-sun)" />
            <span className="shrink-0 text-sm">
              {done}/{g.readingPaths.length}
            </span>
          </span>
        );
      },
    ],
  ];

  return (
    <div>
      <header className="retro relative overflow-hidden !bg-sky/40 p-6 sm:p-8">
        <h1 className="font-display text-[clamp(2rem,4.4vw,3.4rem)] leading-[1.02]">Compare repos</h1>
        <p className="mt-3 max-w-[58ch] text-[16px]">Put two guides side by side to pick where to start: how big each codebase is, how long the reading path takes, and how many places need help.</p>
      </header>

      {guides.length < 2 ? (
        <p className="retro mt-6 p-4">Build at least one guide to compare it with the samples.</p>
      ) : (
        <div className="mt-6 grid grid-cols-2 gap-3 sm:gap-5">
          {pair.map((g, i) => (
            <div key={i} className="space-y-2">
              <RetroSelect label={i ? "Second repo" : "First repo"} value={g.slug} options={options} onChange={i ? setRight : setLeft} className="h-11 text-sm" />
              <button onClick={() => void selectRepo(g.slug)} className="btn btn-sun w-full !min-h-[40px] !text-sm">
                Open guide
              </button>
            </div>
          ))}
          {rows.map(([label, cell]) => (
            <div key={label} className="col-span-2 grid grid-cols-2 gap-3 sm:gap-5">
              <p className="col-span-2 -mb-1 text-xs font-semibold uppercase tracking-wide text-muted">{label}</p>
              {pair.map((g, i) => (
                <div key={i} className="retro-sm !rounded-2xl px-3 py-2.5 text-[14px] sm:px-4">
                  {cell(g)}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
