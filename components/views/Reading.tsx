"use client";

import { useGuide, useReadProgress } from "../state";
import { Icon, Progress } from "../ui";
import { RepoHeader } from "./Overview";

export function ReadingView() {
  const { repo, read, toggleRead, openFile } = useGuide();
  const { done, total } = useReadProgress(repo, read);
  const minutes = repo.readingPath.reduce((a, s) => a + s.minutes, 0);
  const left = repo.readingPath.filter((s) => !read.has(s.path)).reduce((a, s) => a + s.minutes, 0);

  return (
    <div>
      <RepoHeader title="Reading path" />
      <p className="mt-2 max-w-[62ch] text-[15px]">
        {total} files in the order that builds understanding fastest, about {minutes} minutes in all. {left > 0 ? `${left} min left.` : "You're done."}
      </p>
      <div className="mt-4 flex max-w-md items-center gap-3">
        <Progress value={done / total} color="var(--color-sun)" />
        <span className="shrink-0 text-sm font-semibold">
          {done}/{total} read
        </span>
      </div>

      <ol className="relative mt-6 space-y-4 before:absolute before:bottom-6 before:left-[21px] before:top-6 before:w-[3px] before:bg-ink">
        {repo.readingPath.map((s, i) => {
          const isRead = read.has(s.path);
          const file = repo.files.find((f) => f.path === s.path);
          return (
            <li key={s.path} className="relative flex gap-4">
              <button
                onClick={() => toggleRead(s.path)}
                aria-pressed={isRead}
                aria-label={isRead ? `Mark ${s.path} unread` : `Mark ${s.path} read`}
                className={`relative z-10 grid h-11 w-11 shrink-0 place-items-center rounded-full border-[2.5px] border-ink font-display text-lg shadow-[2.5px_2.5px_0_var(--color-ink)] ${
                  isRead ? "bg-mint" : "bg-sun"
                }`}
              >
                {isRead ? <Icon name="check" size={20} /> : i + 1}
              </button>
              <div className={`retro flex-1 p-4 ${isRead ? "opacity-70" : ""}`}>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <button onClick={() => openFile(s.path)} className="code text-[14px] font-semibold underline-offset-4 hover:underline">
                    {s.path}
                  </button>
                  <span className="tag bg-cream">{file?.language}</span>
                  <span className="ml-auto flex items-center gap-1 text-sm text-muted">
                    <Icon name="clock" size={14} /> {s.minutes} min
                  </span>
                </div>
                <p className="mt-1.5 text-[15px]">{s.teaches}</p>
                {file && <p className="mt-1 text-sm text-muted">{file.purpose}</p>}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
