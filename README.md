# GuideHub

**Paste a public GitHub URL. Get an onboarding guide you can check.**

GuideHub reads a repository at one exact commit and builds a guide for newcomers: an overview, a reading path, an architecture map, a file explorer and codebase Q&A. Every claim links to the file and lines it came from. It also helps you find where to contribute: newcomer issues mapped to files, open source communities opening new projects, and Google Summer of Code repos.

[![Live demo](https://img.shields.io/badge/live-guidehub--app.vercel.app-f5c542?style=flat)](https://guidehub-app.vercel.app)
[![CI](https://github.com/anshika-sharma-ya/guidehub/actions/workflows/ci.yml/badge.svg)](https://github.com/anshika-sharma-ya/guidehub/actions/workflows/ci.yml)
![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white)
![Node](https://img.shields.io/badge/Node-20%2B-339933?logo=node.js&logoColor=white)
![Postgres](https://img.shields.io/badge/Postgres-optional-4169e1?logo=postgresql&logoColor=white)
![Tests](https://img.shields.io/badge/tests-102%20passing-brightgreen)
[![Stars](https://img.shields.io/github/stars/anshika-sharma-ya/guidehub?style=flat)](https://github.com/anshika-sharma-ya/guidehub/stargazers)

## Preview

**Try it live: [guidehub-app.vercel.app](https://guidehub-app.vercel.app)** (paste any public GitHub URL, or open a sample guide)

[![GuideHub home: paste a GitHub URL and build a guide](docs/screenshots/home.png)](https://guidehub-app.vercel.app)

| Ask the codebase: answer + the exact cited lines | Contribute: help spots found in the code |
| --- | --- |
| ![Ask view answering "Where does the expiry digest run?" with cited lines](docs/screenshots/ask.png) | ![Contribute view with TODOs, untested files and docs gaps](docs/screenshots/contribute.png) |

<sub>Ask and Contribute shots use the bundled sample repo `pantry-api` with no API key (offline answer mode).</sub>

## At a glance

| | |
| --- | --- |
| Views | 12: Home, Overview, Reading path, Architecture, Files, Ask, Contribute, Communities, Explore, Directory, Compare, Profile |
| Tests | 102 passing (Vitest, including Postgres search tests) |
| Q&A search quality | Hybrid search hit@3: **92%** on specific questions, **67%** on vague ones vs 17% for keyword-only BM25 (`npm run eval:qa`) |
| Unanswerable questions | 2 of 2 in the eval set correctly answered with "no evidence" |
| Keys needed | 0. Claude adds model-written notes; a GitHub token raises rate limits |
| Storage | Postgres (`DATABASE_URL`) or plain JSON files |
| CI | Type check, tests with Postgres, Q&A eval, build, static preview and Docker build on every push |

## Why GuideHub instead of...

| | Reading the README | Pasting code into a chatbot | GuideHub |
| --- | --- | --- | --- |
| Covers the whole repo | Only what the author wrote | Only what fits in the paste | Every source file at one commit, filtered and indexed |
| Can you check it? | Often out of date | Answers can't be traced | Every claim links to the file and line range; citations the app can't verify are dropped |
| When it doesn't know | Silent | May guess | Says "no evidence found" |
| Pinned to a version | No | No | Shows the exact commit; **Check for updates** re-indexes only changed files |
| Where to start contributing | Search issues yourself | Not covered | Good-first issues mapped to files, TODOs, untested and undocumented code, GSoC and foundation repos |
| Cost to run | Free | Needs an AI account | Works with no keys at all |

---

## What you can do

| Feature | What you get |
| --- | --- |
| **Guide** | Summary, tech stack, setup commands and entry points, all cited to real lines |
| **Reading path** | Files to read in order, with time estimates and "mark as read" progress |
| **Architecture** | Module map built from real import lines |
| **Files** | Searchable tree; source with the cited lines highlighted |
| **Ask** | Questions about the code, answered only from what search found, with citations. No evidence means it says so |
| **Contribute** | Good-first issues mapped to likely files, TODOs, untested files, undocumented functions |
| **Communities** | New repos from GSoC, Apache, CNCF, Python, Rust, Mozilla and more |
| **Explore GitHub** | Search public repos and newcomer issues; build a guide in one click |
| **Profile** | Save issues and track them: saved, working, PR open, done |

Works with no keys at all. An Anthropic key adds model-written summaries and answers; a GitHub token raises rate limits.

## Screenshots

**Overview** of a real repo (`cncf/mentoring`): live GitHub stats, the analyzed commit and what to read next.

![Overview of cncf/mentoring](docs/screenshots/overview.png)

**Architecture map**: modules linked by real import lines, with import counts.

![Architecture map](docs/screenshots/architecture.png)

**Communities**, with the Google Summer of Code tab: active GSoC repos, one click to build a guide.

![Communities and Google Summer of Code tab](docs/screenshots/communities-gsoc.png)

---

## How it works

### 1. From URL to guide

```mermaid
flowchart LR
  U([You paste a<br/>GitHub URL]) --> V[Validate<br/>github.com only]
  V --> D[Discover<br/>repo info + head commit]
  D --> DL[Download<br/>tarball of that commit]
  DL --> F[Filter<br/>skip deps, builds,<br/>binaries, big files]
  F --> P[Parse<br/>stack, setup, entry points,<br/>imports, modules]
  P --> I[Index<br/>line-exact chunks]
  I --> M{Model key<br/>set?}
  M -- yes --> E[Claude writes notes<br/>from cited excerpts]
  M -- no --> G
  E --> G[(Guide saved<br/>per commit)]
  G --> UI([Overview · Reading path ·<br/>Architecture · Files])
```

Same commit again? The stored guide opens at once. **Check for updates** re-indexes only the files that changed.

### 2. Asking a question

```mermaid
flowchart TD
  Q([Your question]) --> S[Search chunks<br/>BM25 / Postgres full-text<br/>+ local vector index]
  S --> T{Strong enough<br/>evidence?}
  T -- no --> N([Answer: no evidence found])
  T -- yes --> X[Pick excerpts<br/>still matching the commit]
  X --> A[Write answer<br/>model or offline fallback]
  A --> C[Check citations in code<br/>drop any outside an excerpt]
  C --> R([Answer + citations +<br/>confidence])
```

The model never builds links. The app maps each citation back to real lines and removes anything it cannot verify.

### 3. Finding where to contribute

```mermaid
flowchart LR
  subgraph find["Find a project"]
    C1[Communities tab<br/>GSoC, Apache, CNCF...]
    C2[Explore GitHub<br/>repos + good-first issues]
    C3[Directory<br/>repos added by maintainers]
  end
  C1 --> B[Build guide]
  C2 --> B
  C3 --> B
  B --> CV[Contribute view<br/>issues mapped to files,<br/>TODOs, untested code]
  CV --> P[Save issue to Profile]
  P --> W[saved → working →<br/>PR open → done]
```

The **Google Summer of Code** tab lists active repos tagged `gsoc` on GitHub, with a link to the official GSoC organizations page.

### 4. Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI[Next.js app<br/>React views]
  end
  subgraph Server["Next.js server (API routes)"]
    IMP["/api/import + jobs"]
    ASK["/api/ask"]
    LIVE["/api/repos/[slug]/live"]
    EXP["/api/explore + communities"]
    AUTH["/api/auth"]
  end
  UI --> IMP & ASK & LIVE & EXP & AUTH
  IMP --> GH[(GitHub API<br/>+ codeload)]
  LIVE --> GH
  EXP --> GH
  AUTH --> GH
  IMP --> ST[(Store<br/>Postgres or JSON files)]
  ASK --> ST
  IMP -. optional .-> AI[Claude API]
  ASK -. optional .-> AI
```

---

## Quick start

You need **Node 20+**.

```bash
git clone https://github.com/anshika-sharma-ya/guidehub
cd guidehub
npm install
npm run dev          # open http://localhost:3000 and paste a GitHub URL
```

With Postgres and the production build, in one command:

```bash
docker compose up --build    # http://localhost:3000
```

### Settings (all optional)

Copy `.env.example` to `.env.local` and fill in what you need.

| Variable | What it does |
| --- | --- |
| `ANTHROPIC_API_KEY` | Turns on model-written guides and answers. Without it: heuristics + search only |
| `GUIDEHUB_MODEL` / `GUIDEHUB_MODEL_EFFORT` | Model id (default `claude-opus-5-5`) and effort (`low`, `medium`, `high`) |
| `GUIDEHUB_MODEL_PROVIDER` | Set to `none` to switch the model off |
| `GITHUB_TOKEN` | GitHub limit goes from 60 to 5,000 requests/hour. A token with no permissions is enough |
| `DATABASE_URL` | Use Postgres. Without it, guides are saved as JSON in `.data/` |
| `GUIDEHUB_DATA_DIR` | Folder for the JSON store (default `.data`) |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `SESSION_SECRET` | Turn on "Sign in with GitHub". Callback: `<your site>/api/auth/callback` |
| `APP_URL` | Public URL for the sign-in callback behind a proxy |

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server on port 3000 |
| `npm test` | Unit tests (Vitest) |
| `npm run lint` | TypeScript type check |
| `npm run build && npm start` | Production server |
| `npm run preview` | Static build in `preview/` with sample guides, no server needed |
| `npm run eval:qa` | Search quality on the Q&A eval set |
| `npm run mock-github` | Fake GitHub served from local clones, for offline testing |

CI runs the type check, tests (with Postgres), the Q&A eval, the build, the static preview and a Docker build on every push.

## Deploy

Any Node host works (Render, Railway, Fly.io, a VPS), with optional Postgres. Vercel works too, with one caveat about background jobs. Step by step: **[DEPLOY.md](DEPLOY.md)**.

## Project layout

```
app/          pages and API routes (import, jobs, ask, live, explore, communities, auth, profile)
components/   app frame and views (Home, Overview, Reading, Architecture, Files, Ask, Contribute, ...)
lib/import/   GitHub download, tar reader, filters, analyzer, job runner
lib/model/    Claude adapter, prompts, schema checks
lib/          search, citations, contribute, communities, explore, auth, store
db/           Postgres schema
test/         Vitest tests
scripts/      preview build, Q&A eval, mock GitHub
docs/         developer notes
```

## Rules GuideHub keeps

- **Evidence first:** every setup step, entry point and answer cites real lines.
- **Honest uncertainty:** no evidence, no answer.
- **One exact commit:** every guide shows the commit it analyzed.
- **Repo text is data:** code from a repo is never treated as instructions.
- **Secrets stay on the server.**

Each rule has tests. How they are enforced, how each feature works inside, the import limits and the contribution workflow are in **[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)**.

## Notes

- The sample repos `pantry-api` and `sketchpad` in `lib/samples/` are fictional, written for the demo.
- The visual style was inspired by a retro learning-dashboard reference; no illustrations or content from it are used.
