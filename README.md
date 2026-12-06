<<<<<<< HEAD
# GuideHub

Paste a public GitHub URL, get an onboarding guide you can check.
GuideHub reads a repository and produces an **overview**, a **reading path**, an **architecture map**, a **file explorer** and **codebase Q&A**. Every claim links to the exact file and line range it came from.

> **Status: Milestone 4 + contributor features (live GitHub data, Contribute view, "Add your repo" directory).** Paste any public GitHub URL and GuideHub downloads that exact commit, filters and parses it, builds a cited guide from file structure, then (if a model key is set) has Claude write the summary, module notes and reading-path notes from cited excerpts. Ask searches the repo's chunks (Postgres full-text search, or BM25 in memory), answers only from what it found, and checks every citation in code. With no key everything still works, without the written text.
>
> **Run it, push it, deploy it: see [DEPLOY.md](DEPLOY.md).**

---

## Quick start

```bash
npm install
npm run dev        # http://localhost:3000, paste a GitHub URL
npm test           # unit tests: URL validation, tar/filter, analyzer, citation integrity, stored guides
npm run lint       # TypeScript type check
npm run build && npm start   # production server (or: docker compose up --build)
npm run preview    # static, server-less build in preview/ (samples + snapshot guides)
npm run eval:qa    # retrieval quality on the Q&A eval set
```

Requires Node 20+.

### Configuration (all optional)

| Variable | Default | What it does |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | none | Turns on model-written guides and answers (Claude). Without it: heuristics + retrieval only. |
| `GUIDEHUB_MODEL_PROVIDER` | `anthropic` if a key is set | `none` switches the model off. |
| `GUIDEHUB_MODEL` | `claude-opus-5-5` | Model id. |
| `GUIDEHUB_MODEL_EFFORT` | `medium` | `low`, `medium` or `high`: depth vs cost. |
| `GITHUB_TOKEN` | none | Raises GitHub's API limit from 60 to 5,000 requests/hour. Server-side only. A fine-grained token with no permissions is enough for public repos. |
| `DATABASE_URL` | none | Use Postgres (schema in `db/schema.sql`, applied automatically). Without it, guides are saved as JSON in `.data/`. |
| `GUIDEHUB_DATA_DIR` | `.data` | Folder for the JSON store. |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | none | Turn on "Sign in with GitHub" (OAuth App, no scopes). Callback URL: `<your site>/api/auth/callback`. |
| `SESSION_SECRET` | none | 32+ random characters. Required for sign-in; encrypts stored GitHub tokens (AES-256-GCM). |
| `APP_URL` | request origin | Public URL used for the OAuth callback behind proxies. |
| `GITHUB_API_URL`, `GITHUB_CODELOAD_URL`, `GITHUB_RAW_URL`, `GITHUB_OAUTH_URL` | GitHub | Point the importer and sign-in at a stand-in (see "Testing imports offline"). |

An import makes 2 API calls (repository + head commit) and 1 archive download, so the unauthenticated limit covers about 30 imports an hour.

## What's in the box

| Screen | Hash route | What it shows |
| --- | --- | --- |
| Guides | `#home` | URL box, live import progress with readable errors, imported and sample guides, your progress |
| Overview | `#overview` | Summary, stack, analyzed commit, files indexed/skipped, setup commands, entry points, unknowns, "Check for updates" |
| Reading path | `#reading` | Ordered files with time estimates; mark as read |
| Architecture | `#architecture` | Module map with dependency arrows, inspected vs inferred labels |
| Files | `#files` | Searchable tree, purpose, symbols, source with cited lines highlighted, "View on GitHub" at the analyzed commit |
| Ask | `#ask` | Grounded answers with citations, excerpts, confidence and missing evidence; shows which search engine found them |
| Contribute | `#contribute` | Where to help: newcomer issues mapped to files, TODOs, untested files, undocumented functions |
| Explore GitHub | `#explore` | Search real public repos and newcomer issues; build a guide for any result |
| My profile | `#profile` | Saved issues with progress, preferred languages, issues for you |

The right panel follows you everywhere: next file to read, overall progress and per-module progress. Progress is kept in `localStorage`.

## Project layout

```
app/
  api/import/route.ts   POST { url } → starts an import job
  api/jobs/[id]/        GET job progress (stage, %, message, error)
  api/repos/            GET stored guides; /api/repos/[slug] → full guide
  api/ask/route.ts      POST { slug, question } → grounded answer (model or retrieval fallback)
  api/repos/[slug]/live/route.ts    GET → live stars/issues/head commit + newcomer issues mapped to files
  api/listings/route.ts             GET directory · POST "Add your repo"
  api/explore/route.ts              GET live GitHub search (repos / newcomer issues)
  layout.tsx            fonts, metadata
  page.tsx              mounts <GuideHub />
  globals.css           retro design tokens (Tailwind v4 @theme) and .retro/.btn/.tag classes
components/
  GuideHub.tsx          app frame: sidebar, top search bar, center view, right panel
  RightPanel.tsx        continue reading + module progress
  state.tsx             view routing (hash), selected repo, open file, read progress
  ui.tsx                Icon, Chip, CodeArt, Progress, CiteLink, ConfidenceTag
  views/                Home, Overview, Reading, Architecture, Files, Ask, Contribute
lib/
  import/github.ts      metadata, head commit, tarball download with byte cap (server only)
  import/tar.ts         gzip + tar reader (ustar, pax, GNU long names)
  import/filter.ts      limits, skip rules, language map
  import/analyze.ts     files → guide: stack, setup, entry points, imports, modules, reading path, unknowns
  import/run.ts         pipeline + in-process job runner (dedupe, concurrency cap, timeout, cache by commit)
  store/index.ts        JSON-file store or Postgres store, same interface
  model/index.ts        provider adapter, prompts, zod schemas for guide text and answers
  model/anthropic.ts    Claude provider (structured outputs, refusal fallback, typed errors)
  model/enrich.ts       excerpt selection, merge + validation, grounded answers
  types.ts              Repo, RepoFile, Module, Citation, Answer ...
  github.ts             parseGitHubUrl: host allowlist + owner/name normalization
  cite.ts               resolveCite / isValidCitation: citations must hit real lines
  search.ts             chunking with exact line offsets, code-aware tokens, BM25 ranking, ask()
  eval/qa-set.ts        Q&A eval questions + expected files
  contribute.ts         help spots (TODO, untested, undocumented, project gaps) + issue mapping
  listings.ts           "Add your repo" types and validation
  explore.ts            GitHub search query builder + result mapping
  samples/              pantry-api and sketchpad sample repos (fictional)
db/schema.sql           repositories, files, chunks (tsvector), guides, index_jobs
test/core.test.ts       the guarantees below, checked for every sample
test/import.test.ts     tar reader, filters, analyzer on a synthetic repo
test/stored-guides.test.ts  every guide in .data/ must pass the grounding checks
scripts/make-preview.mjs    static preview build (+ snapshot guides from .data/)
scripts/mock-github.mjs     GitHub stand-in served from local git clones
```

## Design system

The look is a warm "retro sticker" style: cream paper, thick ink outlines, hard offset shadows, slab-serif headings, pill chips with round badges, and a sunny yellow accent.

| Token | Value | Use |
| --- | --- | --- |
| `ink` | `#23212e` | text, outlines, shadows |
| `paper` / `card` / `cream` | `#fcf4e4` / `#fffaf0` / `#f8ecd4` | backgrounds |
| `sun` / `sun-soft` | `#f9c440` / `#fde7a6` | primary actions, highlights, cited lines |
| `rose`, `sky`, `mint`, `lilac` | pastel accents | chips, module colours, tags |
| Fonts | Zilla Slab (headings), Alfa Slab One (logo), Inter (body), JetBrains Mono (code) | |

Building blocks: `.retro` (outlined card + 4px shadow), `.retro-sm` (pill), `.lift` (hover raise), `.btn` / `.btn-sun`, `.tag`. Card art is generated (`CodeArt`), never stock illustrations.

---

## Workflow

### 1. The loop for every change

```mermaid
flowchart LR
  A[Pick the next item<br/>from the milestone] --> B[Branch<br/>feat/m2-tree-fetch]
  B --> C[Write or extend a test<br/>for the guarantee]
  C --> D[Implement]
  D --> E[npm test && npm run lint<br/>&& npm run build]
  E --> F[Check it in the browser<br/>desktop + 390px]
  F --> G[PR with screenshots]
  G --> H[Merge to main<br/>preview redeploys]
```

1. **One thin slice at a time.** Each PR should leave the app working end to end. Prefer "import works for one tiny repo" over "half of every stage".
2. **Branch names:** `feat/…`, `fix/…`, `chore/…`, `docs/…`, prefixed with the milestone when relevant (`feat/m3-reading-path`).
3. **Commits:** small, imperative ("Add tarball fetch with size cap").
4. **Before opening a PR:** `npm test && npm run lint && npm run build` all pass, and you have looked at the change at desktop width and at 390px.
5. **PR description:** what changed, which guarantee it touches, screenshots for UI.

### 2. Guarantees we never break

These come from the product principles and are enforced by tests where possible.

| Guarantee | Where it's enforced |
| --- | --- |
| **Evidence first:** every setup step, entry point and answer cites real lines | `resolveCite` throws on a missing or ambiguous anchor; `test/core.test.ts` |
| **Citation integrity:** the app, not the model, builds links; a citation outside the file is dropped | `isValidCitation` in `lib/cite.ts`, used by `ask()` |
| **Honest uncertainty:** no evidence → say so, never guess | `ask()` returns `confidence: "none"`; tested with an off-topic question |
| **Revision aware:** every guide shows the commit it analyzed | Overview "Analyzed revision" card, right panel header |
| **Only real files:** reading path and modules link only to files in the analyzed revision | test: reading path + module paths ⊆ files |
| **Untrusted source:** repository text is data, never instructions | Rendered as text only; prompts (M3+) wrap source in delimiters and never act on it |
| **Secrets stay server-side** | No keys in the client; M2+ uses route handlers / worker only |

When you add a feature, add the guarantee it needs to this table and a test for it.

### 3. Working with sample data

Sample repos live in `lib/samples/`. Citations use **anchors, not line numbers**, so editing a sample file never silently breaks a citation:

```ts
cite: { path: "src/app.ts", find: "export function createApp", lines: 15 }
```

`find` must match exactly one line in the file; tests fail otherwise.

To add a sample:

1. Create `lib/samples/<name>.ts` exporting a `Repo` (copy `sketchpad.ts` as a template). Mark it fictional in a comment.
2. Register it in `lib/samples/index.ts`.
3. `npm test`: every citation, reading step and module path is checked automatically.

### 4. Milestones

| # | Milestone | Deliverable | Done when |
| --- | --- | --- | --- |
| 1 | **Product shell** ✅ | All five screens on sample data, retro UI, mock Q&A with real retrieval | Full experience navigates with no external services |
| 2 | **Public import** ✅ | URL validation, metadata + head commit, tarball download, file filters, job progress, JSON or Postgres storage, heuristic cited guide | A public repo imports and shows its analyzed commit |
| 3 | **Onboarding guide** ✅ | Model adapter (Claude default, none fallback); model writes summary, module and reading-path notes from cited excerpts; schema-validated, unknown ids/paths dropped | Claims link to inspected files or are labelled inferred |
| 4 | **Grounded Q&A** ✅ | 12-line chunks with exact line numbers; code-aware tokens (camelCase / snake_case split, light stemming); Postgres full-text search (GIN) reranked with BM25, or BM25 in memory for the JSON store; model answers from excerpts only; citations checked in code; eval set with `npm run eval:qa` | Eval: top-3 hit rate 93% in memory, 90% on Postgres (was 48%); unanswerable questions say "no evidence" |
| 4b | **Contribute** ✅ | "Where can I help?" view: open *good first issue* / *help wanted* issues mapped to likely files (same search as Ask), TODO/FIXME comments, source files no test mentions, public functions without doc comments, missing CONTRIBUTING/tests/CI; every spot cites lines; "repos that need help" ranking | Each spot opens the exact lines; works offline (issues fall back to a GitHub search link) |
| 4c | **Live + directory + landing** ✅ | Live GitHub stats and newcomer issues on every guide page (polled every minute, ETag-revalidated); "Add your repo" submissions build a guide and list it in a public directory; Home is a scrolling landing page with scroll-reveal sections | Live bar shows stars/issues/last push and warns when the guide is behind; a submitted repo appears in the directory once its guide is built |
| 4d | **Explore GitHub** ✅ | Live search of public GitHub for repos and newcomer issues, filters, one-click guide | Any public repo with good-first issues can be found and opened as a guide without leaving the app |
| 5 | **Ship-ready** ✅ | See "Milestone 5" below: CI + Docker, GitHub sign-in, smart refresh, import-graph architecture, contributor profile, hybrid (keyword + vector) search, real GitHub data in the preview | CI green; all features covered by tests (93 + 1 Postgres-only) |

### Milestone 5

* **CI** (`.github/workflows/ci.yml`): type check, tests (with a Postgres service, so the Postgres tests run too), `eval:qa`, production build, preview build, then a Docker build with a smoke test.
* **Sign in with GitHub** (`lib/auth.ts`, `/api/auth/*`): OAuth App with no scopes, `state` checked, token sealed with AES-256-GCM in the store, session cookie is `httpOnly` + `SameSite=Lax`. Signed in, your GitHub API calls use your own rate limit, guides you build show under *My guides*, and **"Add your repo" requires push access** to the repo (checked live), so listings are marked *verified*. Without the env vars the site works signed out, as before.
* **Smart refresh** (`lib/import/run.ts`): "Check for updates" compares the stored commit with the new one (GitHub compare API) and re-downloads and re-indexes only changed files (up to 80; more falls back to a full import). Postgres replaces only those files' rows in one transaction. The Overview shows what was refreshed.
* **Architecture from the import graph** (`importEdges` in `lib/import/analyze.ts`): real `import`/`export from`/`require`/Python/Go/Rust `mod`+`use` edges with the line of each import. Module arrows show edge counts; click a module to see the exact import lines, cited.
* **Contributor profile** (`#profile`, `lib/profile.ts`): save issues, move them through *saved → working → PR open → done*, notes, preferred languages (suggested from your own repos when signed in), and "Issues for you" matched to those languages. Stored server-side when signed in, else in the browser.
* **Hybrid search** (`lib/vector.ts`): a local hashed vector index (word stems, trigrams, a small code thesaurus, path features; no external embedding API) next to BM25 / Postgres FTS. When keyword evidence is strong, BM25 wins; when it is weak (vague wording), rankings are fused (RRF). Eval (`npm run eval:qa`, hit@3): specific questions 93% (same as BM25), vague paraphrases **75%** (BM25 56%, vectors alone 69%).
* **Real GitHub data in the preview**: the hosted preview can't call GitHub (sandboxed), so Explore falls back to `data/explore-snapshot.json`, real GitHub search results saved on a date and labelled as a snapshot. Refresh it by saving new responses of the two searches in that file. The live app always calls GitHub.

**How the model step stays honest (M3):** the model gets the heuristic facts plus numbered excerpts (README, manifests, entry points, reading-path files, one file per module), wrapped as untrusted data. Its JSON is validated with zod; text for module ids or paths that don't exist is dropped; the heuristic guide is kept when the call fails, and the failure is listed under "What the guide could not confirm". For Q&A, the model may only cite excerpt ids it was given; the server maps them back to paths and clamps line ranges inside the excerpt, and an answer with no surviving citation is downgraded to low confidence.

Tested without a real key by pointing `ANTHROPIC_BASE_URL` at a mock server (request shape, schema parsing, merge, citations) and with a fake provider in `test/model.test.ts`.

### What Milestone 2 does on import

| Stage | Detail | Limit |
| --- | --- | --- |
| Validate | `github.com` URLs, `owner/repo`, `git@github.com:` forms; everything else rejected | |
| Discover | `GET /repos/{o}/{r}` (refuses private) and `GET /repos/{o}/{r}/commits/{default}` | repo size ≤ 200 MB |
| Download | `codeload.github.com/{o}/{r}/tar.gz/{sha}`, the exact analyzed commit | ≤ 40 MB compressed, abort past it |
| Filter | Skips `node_modules`, `dist`, `build`, `vendor`, `.venv`…, lockfiles, binaries (extension or NUL bytes), minified/generated, files > 200 KB | ≤ 600 files, ≤ 4 MB indexed |
| Parse | Stack from manifests, setup from scripts/Makefile/README code blocks, entry points from `main`/`exports`/scripts/conventions, imports for JS/TS, Python and Go | |
| Index | Saves files, line-exact chunks (Postgres: `tsvector` full-text) and the guide JSON per commit | 90 s per job, 2 jobs at once |

Re-importing the same commit returns the stored guide immediately ("Check for updates" on the Overview). Everything the analyzer could not see goes into "What the guide could not confirm".

### Testing imports offline

When the GitHub API is unreachable (CI, a sandbox) but `git clone` works, serve real repositories through the stand-in:

```bash
git clone --depth 1 https://github.com/expressjs/cors clones/expressjs_cors
npm run mock-github -- ./clones 4555
GITHUB_API_URL=http://localhost:4555 GITHUB_CODELOAD_URL=http://localhost:4555/codeload npm run dev
```

The importer code path is the same; only the base URLs change. Milestone 2 was verified this way on expressjs/cors, sindresorhus/ky, pallets/itsdangerous, spf13/cobra, dtolnay/anyhow and shadcn-ui/taxonomy, with both the JSON store and Postgres 16.

**How Q&A stays grounded (M4):**

1. **Search.** `store.search()` finds chunks. Postgres: `chunks.tsv` holds the same code-aware tokens the app ranks with, so `to_tsquery` finds candidates fast, then BM25 (with a file-path boost, docs/tests down-weighted, max 2 chunks per file) reorders them using repo-wide counts. JSON store: the same BM25 over every chunk in memory.
2. **No evidence, no answer.** If the best score is below `NO_EVIDENCE_SCORE`, the model is not called and the answer says so.
3. **Stale check.** A chunk only counts if its text still equals the file's lines at the analyzed commit.
4. **Citation check.** The model may cite only excerpt ids it was given, inside that excerpt's line range; anything else is removed and counted. An answer left with no citation drops to low confidence.
5. **Shown in the UI.** Each answer shows the search engine, how many excerpts were used, and how many citations were kept or removed.

**Eval set:** `lib/eval/qa-set.ts` lists questions per repo with the files a good answer must cite, plus questions the repo cannot answer. `npm run eval:qa` prints hits per question; `npm test` fails if the top-3 hit rate drops below 85%. Postgres is checked by the same set when `TEST_DATABASE_URL` points at a throwaway database (`test/pg-search.test.ts`). Repos you import into `.data/` are included automatically.

Upgrading a Postgres database from before M4: the schema drops the old `chunks` table on start; press **Refresh** on each guide to rebuild its search index.

**Contribute view (`lib/contribute.ts`, `#contribute`):** help spots are found from the indexed code at the analyzed commit, so they work for samples and in the static preview. Issues come from the live feed below; only open issues with newcomer labels are kept and pull requests are skipped. If GitHub can't be reached, the view says so and links to GitHub's own issue search. Offline testing: put a GitHub-shaped issues array in `<clones>/<owner>_<repo>.issues.json` for `npm run mock-github`. Each import saves `helpCount`, which ranks "Other repos that need help" and shows on Home cards.

**Live GitHub data (`components/live.tsx`, `GET /api/repos/<slug>/live`):** every guide page shows a live bar (stars, forks, open issues and PRs, last push) and the Contribute view's issues come from the same feed. The page polls once a minute while the tab is visible (and right away when you come back to it); one poller per repo is shared by every component. On the server, `getLive()` keeps the last body and its ETag per URL: answers younger than 20 s come from memory, older ones are revalidated with `If-None-Match`, and GitHub's 304 replies don't count against the rate limit. If GitHub fails, the last good answer is shown. When the default branch has moved past the analyzed commit, the bar says so. Set `GITHUB_TOKEN` in production (60 → 5,000 requests per hour). Webhooks (push/issues events) would make updates instant but need a public URL and a secret per repo; polling works everywhere, so it is the default.

**"Add your repo" (`POST /api/listings`, `GET /api/listings`, `lib/listings.ts`):** a maintainer gives a public GitHub URL, their GitHub username, what they want help with and kinds of help (docs, tests, bugs…). The server validates it, rate-limits to 5 submissions per hour per address, starts a normal import, and saves the listing (`.data/listings.json` or the `listings` table). The directory shows a listing once its guide exists, with live stars and open issues and its help-spot count; "Start helping" opens its Contribute view. The username is shown as given: there is no sign-in yet, so ownership is not verified (next step: GitHub OAuth, then check the user has push access).

**Explore GitHub (`#explore`, `GET /api/explore`, `lib/explore.ts`):** browse real public GitHub, not just imported guides. Two tabs: *Repositories* (GitHub repo search with `good-first-issues:>2` or `help-wanted-issues:>2`, min stars, not archived) and *Issues to pick up* (open, unassigned issues labelled "good first issue" or "help wanted"). Filters: free text, language, topic, sort, page. Only known qualifiers are built and user text is stripped of search syntax. Each result has **Build guide** (imports it and opens its Contribute view) or **Open guide** if it already exists. The server caches searches with ETags; GitHub allows 10 searches a minute without `GITHUB_TOKEN` and 30 with it. In the static preview the page calls `api.github.com` straight from the browser (GitHub allows CORS for public reads); if that is blocked it links to the same search on github.com. Offline testing: `npm run mock-github` answers `/search/*` from the local clones.

**Landing page:** Home is a long page: hero with the tagline and the URL box, how it works, the contributor directory, your guides, samples, the pipeline, and a closing call to action. Sections fade in as they scroll into view (`components/reveal.tsx`, IntersectionObserver) and decorative shapes float; both turn off under `prefers-reduced-motion`. On Home the right panel is hidden so the page uses the full width.

### 5. Analysis pipeline

```mermaid
flowchart LR
  V[Validate URL<br/>github.com only] --> D[Discover<br/>metadata, default branch, tree]
  D --> F[Filter<br/>skip deps, builds, binaries, >1 MB]
  F --> P[Parse<br/>language, imports, scripts, config]
  P --> I[Index<br/>chunks with line ranges + commit SHA]
  I --> E[Explain<br/>model writes sections from excerpts]
  E --> S[(guides JSON<br/>per commit)]
  I --> Q[Q&A retrieval]
```

Tables: `repositories`, `files`, `chunks`, `guides`, `index_jobs` (see `lib/types.ts` for the shapes the UI already expects). Limits to set in M2: max files, max bytes per file, total bytes, job timeout, requests per IP.

### 6. Model calls (M3+)

* One server-side adapter (`lib/model.ts`) so the provider can be swapped.
* Send repository metadata plus **selected excerpts**, never the whole repo.
* Ask for structured JSON (`summary`, `stack`, `setup`, `entryPoints`, `modules`, `readingPath`, `unknowns`) and validate with a schema before saving.
* Cache guides by `repo + commit SHA`.
* For Q&A, the model may only cite chunk IDs it was given; the app maps IDs back to path and lines and drops anything else.
* Keep the deterministic `ask()` in `lib/search.ts` as the offline fallback and the test double.

### 7. Definition of done (any PR)

- [ ] Tests, type check and build pass
- [ ] New claims in the UI carry a citation or an "inferred" label
- [ ] Works at 390px and 1440px, keyboard focus visible
- [ ] No secrets or tokens in client code
- [ ] README updated if the workflow, routes or guarantees changed

---

## Hosting the preview

`npm run preview` writes `preview/`: a static export (no API routes) with relative asset paths, so it can be served from any sub-path (an artifact, GitHub Pages, S3). Guides already in `.data/` ship as read-only snapshots under `preview/guides/`. Importing needs the real server: any Node host (Vercel, Fly, Render, a VPS) with optional Postgres. On serverless hosts, move the job runner to a queue (Postgres `FOR UPDATE SKIP LOCKED` is enough) because in-process jobs stop when the request ends.

## Notes

* `guidehub-samples/pantry-api` and `guidehub-samples/sketchpad` are **fictional** repositories written for the demo.
* GuideHub's visual style was inspired by a retro learning-dashboard reference; no illustrations or content from it are used.
=======
# guidehub
>>>>>>> cb4fe4c1a4f2123efe1f7ae8f57a25e96782129d
