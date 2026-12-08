"use client";

import { useEffect, useRef, useState } from "react";
import { SAMPLES } from "@/lib/samples";
import { searchRepo } from "@/lib/search";
import { GuideProvider, useGuide, type View } from "./state";
import { Icon } from "./ui";
import { RightPanel } from "./RightPanel";
import { HomeView } from "./views/Home";
import { OverviewView } from "./views/Overview";
import { ReadingView } from "./views/Reading";
import { ArchitectureView } from "./views/Architecture";
import { FilesView } from "./views/Files";
import { AskView } from "./views/Ask";
import { ContributeView } from "./views/Contribute";
import { ExploreView } from "./views/Explore";
import { ProfileView } from "./views/Profile";
import { CommunitiesView } from "./views/Communities";
import { CompareView } from "./views/Compare";
import { AccountButton } from "./account";
import { RetroSelect } from "./RetroSelect";

export function GuideHub() {
  return (
    <GuideProvider>
      <Shell />
    </GuideProvider>
  );
}

const NAV: { view: View; label: string; icon: string }[] = [
  { view: "overview", label: "Overview", icon: "compass" },
  { view: "reading", label: "Reading path", icon: "route" },
  { view: "architecture", label: "Architecture", icon: "map" },
  { view: "files", label: "Files", icon: "folder" },
  { view: "ask", label: "Ask", icon: "chat" },
  { view: "contribute", label: "Contribute", icon: "heart" },
];

function Scribbles() {
  return (
    <svg className="pointer-events-none fixed inset-0 -z-0 h-full w-full" viewBox="0 0 1200 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <path d="M-40 230 C 120 170, 220 260, 120 330" stroke="#f9c440" strokeWidth="70" fill="none" strokeLinecap="round" />
      <path d="M420 -30 C 380 60, 470 90, 520 20" stroke="#f9c440" strokeWidth="44" fill="none" strokeLinecap="round" />
      <path d="M1000 820 C 1060 700, 1220 720, 1170 860 C 1130 960, 980 900, 1060 800" stroke="#f9c440" strokeWidth="22" fill="none" strokeLinecap="round" />
      <g fill="#d9d6cf">
        <ellipse cx="225" cy="25" rx="18" ry="12" />
        <ellipse cx="330" cy="40" rx="14" ry="10" />
        <ellipse cx="800" cy="35" rx="22" ry="14" />
      </g>
    </svg>
  );
}

function Shell() {
  const { view, go, repo, imported, selectRepo } = useGuide();
  // Imported guides first, then the built-in samples; the open guide is always listed.
  const guides = [...imported, ...SAMPLES, repo].filter((g, i, all) => all.findIndex((x) => x.slug === g.slug) === i);
  const isHome = view === "home";
  // "None" in the switcher hides the guide's sections until a guide is opened again.
  const [noGuide, setNoGuide] = useState(false);
  const inGuide = NAV.some((n) => n.view === view);
  useEffect(() => {
    if (inGuide) setNoGuide(false);
  }, [inGuide]);
  // Phones: the sidebar folds into a menu that closes after each pick.
  const [menu, setMenu] = useState(false);
  useEffect(() => setMenu(false), [view, repo.slug, noGuide]);
  const isWide = isHome || view === "explore" || view === "profile" || view === "communities" || view === "compare";

  return (
    <div className="relative min-h-screen p-0 sm:p-4 lg:p-6">
      <Scribbles />
      <div className="scroll-progress" aria-hidden />
      {/* The page itself scrolls; the frame grows with its content so nothing is cut off.
          overflow-clip (not hidden) keeps the rounded corners without breaking the sticky sidebar. */}
      <div className={`relative mx-auto flex min-h-[calc(100dvh-48px)] max-w-[1440px] flex-col overflow-clip border-ink bg-paper sm:rounded-[30px] sm:border-[3px] sm:shadow-[8px_8px_0_var(--color-ink)] lg:grid ${isWide ? "lg:grid-cols-[232px_minmax(0,1fr)]" : "lg:grid-cols-[232px_minmax(0,1fr)_340px]"}`}>
        {/* Sidebar */}
        <aside className="border-ink bg-card lg:border-r-[2.5px]">
          <div className="scroll-thin flex flex-col lg:sticky lg:top-0 lg:max-h-[100dvh] lg:min-h-[min(100dvh,760px)] lg:overflow-y-auto">
          <div className="flex items-center justify-between px-5 pb-2 pt-5 lg:px-6 lg:pt-8">
            <button onClick={() => go("home")} className="text-[1.65rem] leading-none" style={{ fontFamily: "var(--font-logo)" }}>
              GuideHub<span className="text-sun">.</span>
            </button>
            <div className="flex items-center gap-2">
            <ThemeToggle />
            <button
              onClick={() => setMenu((m) => !m)}
              aria-expanded={menu}
              aria-controls="site-menu"
              aria-label={menu ? "Close menu" : "Open menu"}
              className={`retro-sm grid h-11 w-11 place-items-center lg:hidden ${menu ? "!bg-sun" : ""}`}
            >
              <Icon name="menu" size={20} />
            </button>
            </div>
          </div>
          <div id="site-menu" className={`${menu ? "flex" : "hidden"} flex-col lg:flex lg:flex-1`}>
          <div className="px-4 pt-3 lg:px-5">
            <AccountButton go={go} />
          </div>
          <nav className="flex flex-col gap-2 px-4 pb-4 pt-3 lg:mt-6 lg:pb-3 lg:pt-2" aria-label="Main">
            <NavItem active={isHome} icon="home" label="Guides" onClick={() => go("home")} />
            <NavItem active={view === "explore"} icon="search" label="Explore GitHub" onClick={() => go("explore")} />
            <NavItem active={view === "profile"} icon="heart" label="My profile" onClick={() => go("profile")} />
            <div className="px-1 pt-5">
              <p className="mb-1 px-2 text-[11px] text-muted">Current guide</p>
              <RetroSelect
                label="Switch guide"
                value={noGuide ? "" : repo.slug}
                options={[{ value: "", label: "None" }, ...guides.map((g) => ({ value: g.slug, label: g.name, title: `${g.owner}/${g.name}` }))]}
                onChange={(s) => {
                  if (s) return void selectRepo(s, inGuide ? view : "overview");
                  setNoGuide(true);
                  go("home");
                }}
                className="h-10 text-[13px]"
              />
            </div>
            {!noGuide && NAV.map((n) => (
              <NavItem key={n.view} active={view === n.view} icon={n.icon} label={n.label} onClick={() => go(n.view)} />
            ))}
            <NavItem active={view === "communities"} icon="compass" label="Communities" onClick={() => go("communities")} />
            <NavItem active={view === "compare"} icon="map" label="Compare repos" onClick={() => go("compare")} />
          </nav>
          <div className="mt-auto hidden p-5 lg:block [@media(max-height:820px)]:!hidden">
            <ImportPromo />
          </div>
          </div>
          </div>
        </aside>

        {/* Center */}
        <main id="main" className="min-w-0 bg-paper px-4 pb-16 pt-5 sm:px-7 lg:pt-7">
          {view !== "explore" && view !== "profile" && view !== "communities" && view !== "compare" && (
            <div className="sticky top-0 z-30 -mx-4 -mt-5 bg-paper/85 px-4 pb-3 pt-5 backdrop-blur-md sm:-mx-7 sm:px-7 lg:-mt-7 lg:pt-7">
              <TopBar />
            </div>
          )}
          <div key={view} className="view-enter mt-3">
            {view === "home" && <HomeView />}
            {view === "overview" && <OverviewView />}
            {view === "reading" && <ReadingView />}
            {view === "architecture" && <ArchitectureView />}
            {view === "files" && <FilesView />}
            {view === "ask" && <AskView />}
            {view === "contribute" && <ContributeView />}
            {view === "explore" && <ExploreView />}
            {view === "profile" && <ProfileView />}
            {view === "communities" && <CommunitiesView />}
            {view === "compare" && <CompareView />}
          </div>
        </main>

        {/* Right (guide pages only; the landing page uses the full width) */}
        {!isWide && (
          <aside className="border-t-[2.5px] border-ink bg-paper px-5 pb-16 pt-6 lg:border-l-[2.5px] lg:border-t-0 lg:pt-7">
            <div className="scroll-thin lg:sticky lg:top-0 lg:-mt-7 lg:max-h-[100dvh] lg:overflow-y-auto lg:py-7 lg:pr-1">
              <RightPanel />
            </div>
          </aside>
        )}
      </div>
      <BackToTop />
    </div>
  );
}

/** Round "back to top" button, shown once you have scrolled down a screen or so. */
function BackToTop() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const on = () => setShow(window.scrollY > 700);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  return (
    <button
      aria-label="Back to top"
      tabIndex={show ? 0 : -1}
      onClick={() => window.scrollTo({ top: 0 })}
      className={`retro-sm lift fixed bottom-5 right-5 z-40 grid h-12 w-12 place-items-center !bg-sun transition-opacity duration-300 ${show ? "opacity-100" : "pointer-events-none opacity-0"}`}
    >
      <Icon name="back" className="rotate-90" />
    </button>
  );
}

/** Light / dark switch; the choice is remembered in this browser. */
function ThemeToggle() {
  const [dark, setDark] = useState(false);
  useEffect(() => setDark(document.documentElement.classList.contains("dark")), []);
  const flip = () => {
    const next = !dark;
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("guidehub:theme", next ? "dark" : "light");
    } catch {
      /* not saved; still switches */
    }
    setDark(next);
  };
  return (
    <button onClick={flip} aria-pressed={dark} aria-label={dark ? "Switch to light mode" : "Switch to dark mode"} title={dark ? "Light mode" : "Dark mode"} className="retro-sm lift grid h-11 w-11 place-items-center text-lg">
      <span aria-hidden>{dark ? "☀" : "☾"}</span>
    </button>
  );
}

function NavItem({ active, icon, label, onClick }: { active: boolean; icon: string; label: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={`flex min-h-[44px] shrink-0 items-center gap-3 rounded-full border-[2.5px] px-4 font-display text-[1.05rem] transition-colors ${
        active ? "border-ink bg-nav shadow-[3px_3px_0_var(--color-ink)]" : "border-transparent hover:bg-cream"
      }`}
    >
      <Icon name={icon} size={19} />
      <span className="whitespace-nowrap">{label}</span>
    </button>
  );
}

function ImportPromo() {
  const { go } = useGuide();
  return (
    <div className="retro overflow-hidden !bg-sun-soft">
      <div className="relative h-24 border-b-[2.5px] border-ink bg-sun">
        <div className="absolute left-4 top-4 h-16 w-12 rotate-[-8deg] rounded-md border-[2.5px] border-ink bg-card" />
        <div className="absolute left-10 top-3 h-16 w-12 rotate-[6deg] rounded-md border-[2.5px] border-ink bg-rose" />
        <div className="absolute right-6 top-5 h-12 w-12 rounded-full border-[3px] border-ink bg-sky" />
        <div className="absolute right-3 top-[60px] h-3 w-8 rotate-45 rounded-full border-[2.5px] border-ink bg-ink" />
      </div>
      <div className="p-4">
        <p className="font-display text-lg leading-snug">Guide any public repo</p>
        <button className="btn mt-3 w-full" onClick={() => go("home")}>
          Paste a URL
        </button>
      </div>
    </div>
  );
}

function TopBar() {
  const { repo, view, go, openFile, askQuestion } = useGuide();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const hits = searchRepo(repo, q);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const submit = () => {
    if (!q.trim()) return;
    if (hits.length && !q.includes(" ")) openFile(hits[0].path);
    else askQuestion(q.trim());
    setOpen(false);
    setQ("");
  };

  return (
    <div className="flex items-center gap-3">
      <button
        className="retro-sm lift grid h-11 w-11 shrink-0 place-items-center"
        aria-label="Back to guides"
        onClick={() => (view === "home" ? undefined : go(view === "overview" || view === "explore" || view === "profile" || view === "communities" || view === "compare" ? "home" : "overview"))}
      >
        <Icon name="back" />
      </button>
      <div ref={box} className="relative min-w-0 flex-1">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="retro-sm flex h-11 items-center gap-2 pl-5 pr-3"
        >
          <input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            placeholder={`Search ${repo.name} files and symbols, or ask a question`}
            className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted"
            aria-label="Search files or ask"
          />
          <button type="submit" aria-label="Search" className="grid h-8 w-8 place-items-center">
            <Icon name="search" />
          </button>
        </form>
        {open && q.trim() && (
          <div className="retro absolute inset-x-0 top-[52px] z-20 overflow-hidden p-2">
            {hits.map((h) => (
              <button
                key={h.kind + h.path + h.label}
                onClick={() => {
                  openFile(h.path);
                  setOpen(false);
                  setQ("");
                }}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-cream"
              >
                <span className="tag" style={{ background: h.kind === "file" ? "#9fd6c6" : "#c3b3f2" }}>
                  {h.kind}
                </span>
                <span className="code truncate">{h.label}</span>
                {h.kind === "symbol" && <span className="ml-auto truncate text-xs text-muted">{h.path}</span>}
              </button>
            ))}
            <button onClick={submit} className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-cream">
              <span className="tag bg-sun-soft">ask</span>
              <span className="truncate">“{q.trim()}”</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
