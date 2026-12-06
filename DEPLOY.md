# Run GuideHub locally and deploy it

Commands are shown for **Windows PowerShell** first, then macOS/Linux where they differ.

---

## 1. Run locally

### What you need

| Tool | Why | Check |
| --- | --- | --- |
| Node.js 20 or newer | runs the app | `node -v` |
| Git | push to GitHub | `git --version` |
| Docker Desktop (optional) | runs Postgres with one command | `docker -v` |

### Level 1: quick start, no database (2 minutes)

```powershell
cd guidehub
npm install
copy .env.example .env.local      # macOS/Linux: cp .env.example .env.local
npm run dev
```

Open http://localhost:3000 and paste a public GitHub URL, for example `https://github.com/expressjs/cors`.

* Guides are saved as JSON in `.data/`.
* No `ANTHROPIC_API_KEY`: the guide comes from file-structure analysis only, and Ask shows the relevant source lines without a written answer. Add a key to get model-written summaries and answers.
* No `GITHUB_TOKEN`: 60 GitHub API calls an hour, which is about 30 imports. Add one to raise it to 5,000.

### Level 2: with the backend (Postgres + model)

1. Start Postgres (Docker Desktop must be running):

   ```powershell
   docker compose up -d db
   ```

2. Edit `.env.local`:

   ```ini
   DATABASE_URL=postgres://guidehub:guidehub@localhost:5432/guidehub
   ANTHROPIC_API_KEY=sk-ant-...        # console.anthropic.com → API keys
   GITHUB_TOKEN=github_pat_...         # github.com/settings/tokens → fine-grained, public repos, no permissions
   ```

3. Run it:

   ```powershell
   npm run dev
   ```

   Tables are created automatically on first use (`db/schema.sql`). To look at the data:
   `docker compose exec db psql -U guidehub -c "select slug, analyzed_commit_sha from repositories;"`

There is no separate worker process to start: imports run inside the Next.js server (one job per repo, two at a time, 90-second cap). See "Scaling" below for when to split it out.

### Level 3: the production build, exactly as it will deploy

```powershell
docker compose up --build
```

This builds the `Dockerfile` (Next.js standalone server) and runs it next to Postgres on http://localhost:3000. Keys come from a `.env` file next to `docker-compose.yml`.

### Checks before you push

```powershell
npm test          # unit tests; Postgres ones run when TEST_DATABASE_URL is set
npm run eval:qa   # search quality report
npm run lint      # type check
npm run build     # production build
```

---

## 2. Push to GitHub yourself

1. Create an empty repository on GitHub (no README, no .gitignore): https://github.com/new, for example `guidehub`.
2. In the project folder:

   ```powershell
   git init
   git add .
   git commit -m "GuideHub: milestones 1-3"
   git branch -M main
   git remote add origin https://github.com/<your-username>/guidehub.git
   git push -u origin main
   ```

`.gitignore` already keeps out `node_modules`, `.next`, `.data`, `preview` and every `.env*` file except `.env.example`, so your keys are never committed. Check with `git status` before the first commit: no `.env.local` should appear.

---

## 3. Deploy

GuideHub needs a **long-running Node server** (imports run in the background after the request returns) and, ideally, **Postgres**. Pick one:

### Option A (recommended): Render, Railway or Fly.io with the Dockerfile

**Render** (free tier works for a demo):

1. https://dashboard.render.com → New → **Postgres**. Copy its *Internal Database URL*.
2. New → **Web Service** → connect your GitHub repo. Render detects the `Dockerfile`.
3. Environment variables:

   | Key | Value |
   | --- | --- |
   | `DATABASE_URL` | the Internal Database URL from step 1 |
   | `ANTHROPIC_API_KEY` | your key (optional) |
   | `GITHUB_TOKEN` | your token (recommended on a public site) |
   | `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `SESSION_SECRET`, `APP_URL` | optional, for "Sign in with GitHub" (see below) |

4. Deploy. Every push to `main` redeploys.

**Railway**: New Project → Deploy from GitHub repo → add the **PostgreSQL** plugin → in the app's Variables, set `DATABASE_URL=${{Postgres.DATABASE_URL}}` plus the keys. Railway builds the Dockerfile.

**Fly.io**: `fly launch` (detects the Dockerfile) → `fly postgres create` → `fly postgres attach` (sets `DATABASE_URL`) → `fly secrets set ANTHROPIC_API_KEY=... GITHUB_TOKEN=...` → `fly deploy`.

### Option B: any VPS

Install Docker, clone your repo, create `.env` with the keys, run `docker compose up -d --build`. Put Caddy or nginx in front for HTTPS.

### Option C: Vercel (works with one caveat)

Vercel builds Next.js without changes. Add a Postgres database (Vercel Marketplace → Neon) and set the same variables. **Caveat:** serverless functions stop when the response is sent, so a background import can be cut off. For a demo it usually finishes; for real use, move the job runner to a queue (see Scaling) or pick Option A.

### Option D: static preview only (GitHub Pages, Netlify, S3)

`npm run preview` writes `preview/`: samples plus read-only snapshots of guides you imported locally. No importing or model answers. Upload the folder anywhere.

---

### Turn on "Sign in with GitHub" (optional)

1. https://github.com/settings/developers → **New OAuth App**.
2. Homepage URL: your site. Callback URL: `https://<your site>/api/auth/callback`.
3. Copy the Client ID, generate a client secret.
4. Set `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `SESSION_SECRET` (32+ random chars) and `APP_URL` on the host. Redeploy.

For local testing make a second OAuth App with callback `http://localhost:3000/api/auth/callback`.

## Ship checklist

- [ ] `npm ci && npm run lint && npm test && npm run build` pass locally (CI runs the same on every push).
- [ ] `docker build -t guidehub .` works.
- [ ] **Real API key test** (local, before deploy): put `ANTHROPIC_API_KEY` in `.env.local`, `npm run dev`, import `expressjs/cors`. Overview says "Written by claude-opus-5-5"; ask "how are preflight requests handled?" and check every citation opens the right lines. Then set `GUIDEHUB_MODEL_EFFORT=low` and repeat to compare cost/quality.
- [ ] Postgres: set `DATABASE_URL`, import 2 repos, restart, guides still there. Click "Check for updates" on one: the message says "Smart refresh" or "up to date".
- [ ] Sign-in (if enabled): sign in, list a repo you own (shows *verified*), try one you don't (refused).
- [ ] `.env` / `.env.local` are not committed (`git status` shows neither).
- [ ] Set `GITHUB_TOKEN` on the host (public sites run out of the 60/hour limit fast).
- [ ] After deploy: run section 4 below.

## 4. After deploying

* Open the site, import `expressjs/cors`. The Overview should say "Written by claude-opus-5-5" if the key is set, or "From file structure only" if not.
* Keys stay on the server. The browser never sees `ANTHROPIC_API_KEY`, `GITHUB_TOKEN` or `DATABASE_URL`.
* Costs: each import makes one model call (about 15-25k input tokens) and each question one more (about 5k). Set `GUIDEHUB_MODEL_EFFORT=low` to spend less, or `GUIDEHUB_MODEL_PROVIDER=none` to turn the model off.

## 5. Scaling (later)

When several people import at once, move jobs out of the web process: insert into `index_jobs`, and run a worker loop that claims jobs with `select ... for update skip locked`. The pipeline function (`importRepo` in `lib/import/run.ts`) does not need to change.

Request limits per client address (`lib/ratelimit.ts`): 10 imports and 60 questions an hour, 30 Explore searches a minute, 5 listings an hour. They live in the process's memory and read the address from `x-real-ip` (or the last `x-forwarded-for` entry), so run behind one proxy such as Vercel, Render or nginx. With several instances, move the counts to Postgres or Redis.
