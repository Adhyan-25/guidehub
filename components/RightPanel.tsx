"use client";

import { SAMPLES } from "@/lib/samples";
import { useGuide, useReadProgress } from "./state";
import { Avatar, CodeArt, Icon, Progress, fmtDate, shortSha } from "./ui";

const BAR_COLORS = ["#c3b3f2", "#f9c440", "#8fa6f5", "#9fd6c6", "#f6b8c8"];

export function RightPanel() {
  const { repo, read, view, openFile, toggleRead, selectRepo, imported } = useGuide();
  const { done, total, next } = useReadProgress(repo, read);
  const stepIdx = next ? repo.readingPath.indexOf(next) : -1;

  if (view === "home") {
    return (
      <div>
        <div className="flex items-center gap-3">
          <Avatar text="GH" color="#f9c440" size={52} />
          <div>
            <p className="font-display text-xl leading-tight">Welcome back</p>
            <p className="text-sm text-muted">Pick up a guide where you left off.</p>
          </div>
        </div>
        <h2 className="font-display mb-3 mt-7 text-[1.35rem]">Your guides</h2>
        <div className="space-y-4">
          {[
            ...imported.map((r) => ({ slug: r.slug, owner: r.owner, name: r.name, color: r.color, paths: r.readingPaths })),
            ...SAMPLES.map((r) => ({ slug: r.slug, owner: r.owner, name: r.name, color: r.color, paths: r.readingPath.map((s) => s.path) })),
          ].map((g) => (
            <GuideProgressCard key={g.slug} g={g} />
          ))}
        </div>
        <p className="mt-6 text-xs text-muted">Progress is kept in this browser only.</p>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center gap-3">
        <Avatar text={repo.name} color={repo.color} size={52} />
        <div className="min-w-0">
          <p className="font-display truncate text-xl leading-tight">{repo.name}</p>
          <p className="flex items-center gap-1 text-sm text-muted">
            <Icon name="git" size={14} />
            <span className="code text-[12px]">{shortSha(repo.commitSha)}</span> · {fmtDate(repo.analyzedAt)}
          </p>
        </div>
      </div>

      <h2 className="font-display mb-3 mt-7 text-[1.35rem]">Continue reading</h2>
      {next ? (
        <div className="retro overflow-hidden">
          <div className="relative">
            <CodeArt seed={next.path} color={repo.color} height={128} />
            <span className="tag absolute left-3 top-3 z-10 bg-rose">Next up</span>
          </div>
          <div className="bg-[#ece7dc] p-4">
            <button className="code block w-full truncate text-left text-[14px] font-semibold hover:underline" onClick={() => openFile(next.path)}>
              {next.path}
            </button>
            <p className="mt-1 text-sm text-muted">{next.teaches}</p>
            <div className="mt-3 flex items-center justify-between text-sm">
              <span className="font-medium">
                Step {stepIdx + 1} of {total}
              </span>
              <span className="flex items-center gap-1 text-muted">
                <Icon name="clock" size={14} /> {next.minutes} min
              </span>
            </div>
            <button className="btn btn-sun mt-3 w-full !min-h-[40px] !text-base" onClick={() => toggleRead(next.path)}>
              <Icon name="check" size={18} /> Mark as read
            </button>
          </div>
        </div>
      ) : (
        <div className="retro bg-mint p-5">
          <p className="font-display text-lg">Reading path complete</p>
          <p className="mt-1 text-sm">All {total} steps read. Try the Ask tab next.</p>
        </div>
      )}
      <div className="mt-3 flex items-center gap-3 text-sm">
        <Progress value={done / total} color="var(--color-sun)" />
        <span className="shrink-0 font-semibold">
          {done}/{total}
        </span>
      </div>

      <h2 className="font-display mb-3 mt-7 text-[1.35rem]">Modules</h2>
      <div className="space-y-3.5">
        {repo.modules.map((m, i) => {
          const r = m.paths.filter((p) => read.has(p)).length;
          return (
            <button
              key={m.id}
              onClick={() => openFile(m.paths[0])}
              className="retro lift flex w-full items-center gap-3 overflow-hidden p-2 pr-3 text-left"
            >
              <div className="h-[72px] w-[72px] shrink-0 overflow-hidden rounded-xl border-[2.5px] border-ink">
                <CodeArt seed={m.id} color={BAR_COLORS[i % BAR_COLORS.length]} height={72} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-semibold">{m.name}</p>
                <p className="truncate text-xs text-muted">{m.summary}</p>
                <div className="mt-1.5 flex justify-between text-[11px] text-muted">
                  <span>
                    {r}/{m.paths.length} files
                  </span>
                  <span>{Math.round((r / m.paths.length) * 100)}%</span>
                </div>
                <Progress value={r / m.paths.length} color={BAR_COLORS[i % BAR_COLORS.length]} />
              </div>
            </button>
          );
        })}
      </div>
      <button className="mt-6 text-sm underline underline-offset-4" onClick={() => void selectRepo(repo.slug, "reading")}>
        Open the full reading path
      </button>
    </div>
  );
}

function GuideProgressCard({ g }: { g: { slug: string; owner: string; name: string; color: string; paths: string[] } }) {
  const { selectRepo, readFor } = useGuide();
  const read = readFor(g.slug);
  const total = Math.max(1, g.paths.length);
  const done = g.paths.filter((p) => read.has(p)).length;
  return (
    <button onClick={() => void selectRepo(g.slug)} className="retro lift flex w-full items-center gap-3 p-2 pr-3 text-left">
      <div className="h-[72px] w-[72px] shrink-0 overflow-hidden rounded-xl border-[2.5px] border-ink">
        <CodeArt seed={g.slug} color={g.color} height={72} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{g.name}</p>
        <p className="truncate text-xs text-muted">{g.owner}</p>
        <div className="mt-1.5 flex justify-between text-[11px] text-muted">
          <span>
            Step {Math.min(done + 1, total)} of {total}
          </span>
          <span>{Math.round((done / total) * 100)}%</span>
        </div>
        <Progress value={done / total} color={g.color} />
      </div>
    </button>
  );
}
