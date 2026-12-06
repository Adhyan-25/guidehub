import type { Repo } from "../types";

// A fictional sample repository, written for GuideHub's demo mode.
// It is not a real GitHub project.

const files: Repo["files"] = [
  {
    path: "README.md",
    language: "Markdown",
    purpose: "Project intro and quick start.",
    symbols: [],
    content: `# pantry-api

A small REST API that tracks what is in a shared kitchen pantry and
emails a daily digest of items that expire soon.

## Quick start

1. Copy .env.example to .env and fill in DATABASE_URL.
2. npm install
3. npm run db:migrate
4. npm run dev

The API listens on PORT (default 4000). Every /items request needs
an x-api-key header that matches API_KEY.
`,
  },
  {
    path: "package.json",
    language: "JSON",
    purpose: "Scripts and dependencies.",
    symbols: ["dev", "build", "start", "db:migrate", "test"],
    content: `{
  "name": "pantry-api",
  "version": "1.4.0",
  "type": "module",
  "scripts": {
    "dev": "tsx watch src/index.ts",
    "build": "tsc -p .",
    "start": "node dist/index.js",
    "db:migrate": "psql $DATABASE_URL -f src/db/migrations/001_init.sql",
    "test": "vitest run"
  },
  "dependencies": {
    "express": "^4.19.2",
    "pg": "^8.11.5",
    "node-cron": "^3.0.3",
    "zod": "^3.23.8"
  },
  "devDependencies": {
    "tsx": "^4.7.2",
    "typescript": "^5.4.5",
    "vitest": "^1.6.0",
    "supertest": "^7.0.0"
  }
}
`,
  },
  {
    path: ".env.example",
    language: "Env",
    purpose: "Every environment variable the app reads.",
    symbols: ["DATABASE_URL", "API_KEY", "PORT", "DIGEST_CRON"],
    content: `DATABASE_URL=postgres://pantry:pantry@localhost:5432/pantry
API_KEY=change-me
PORT=4000
DIGEST_CRON=0 7 * * *
`,
  },
  {
    path: "src/index.ts",
    language: "TypeScript",
    purpose: "Process entry: loads config, starts HTTP server and the digest job.",
    symbols: ["main"],
    content: `import { createApp } from "./app.js";
import { config } from "./config.js";
import { pool } from "./db/pool.js";
import { scheduleExpiryDigest } from "./jobs/expiryDigest.js";

async function main() {
  await pool.query("select 1");
  const app = createApp();
  app.listen(config.port, () => {
    console.log("pantry-api listening on " + config.port);
  });
  scheduleExpiryDigest(config.digestCron);
}

main().catch((err) => {
  console.error("failed to start", err);
  process.exit(1);
});
`,
  },
  {
    path: "src/config.ts",
    language: "TypeScript",
    purpose: "Validates environment variables with zod at startup.",
    symbols: ["config", "Env"],
    content: `import { z } from "zod";

const Env = z.object({
  DATABASE_URL: z.string().url(),
  API_KEY: z.string().min(8),
  PORT: z.coerce.number().default(4000),
  DIGEST_CRON: z.string().default("0 7 * * *"),
});

const env = Env.parse(process.env);

export const config = {
  databaseUrl: env.DATABASE_URL,
  apiKey: env.API_KEY,
  port: env.PORT,
  digestCron: env.DIGEST_CRON,
};
`,
  },
  {
    path: "src/app.ts",
    language: "TypeScript",
    purpose: "Builds the Express app: middleware, routes and error handler.",
    symbols: ["createApp"],
    content: `import express from "express";
import { requireApiKey } from "./middleware/auth.js";
import { healthRouter } from "./routes/health.js";
import { itemsRouter } from "./routes/items.js";

export function createApp() {
  const app = express();
  app.use(express.json());

  app.use("/health", healthRouter);
  app.use("/items", requireApiKey, itemsRouter);

  app.use((err, _req, res, _next) => {
    const status = err.status ?? 500;
    res.status(status).json({ error: err.message ?? "internal error" });
  });

  return app;
}
`,
  },
  {
    path: "src/middleware/auth.ts",
    language: "TypeScript",
    purpose: "API key check for protected routes.",
    symbols: ["requireApiKey"],
    content: `import type { Request, Response, NextFunction } from "express";
import { timingSafeEqual } from "node:crypto";
import { config } from "../config.js";

export function requireApiKey(req: Request, res: Response, next: NextFunction) {
  const given = Buffer.from(req.header("x-api-key") ?? "");
  const expected = Buffer.from(config.apiKey);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return res.status(401).json({ error: "missing or invalid api key" });
  }
  next();
}
`,
  },
  {
    path: "src/routes/health.ts",
    language: "TypeScript",
    purpose: "Liveness endpoint that also pings the database.",
    symbols: ["healthRouter"],
    content: `import { Router } from "express";
import { pool } from "../db/pool.js";

export const healthRouter = Router();

healthRouter.get("/", async (_req, res) => {
  await pool.query("select 1");
  res.json({ ok: true });
});
`,
  },
  {
    path: "src/routes/items.ts",
    language: "TypeScript",
    purpose: "CRUD endpoints for pantry items, with request validation.",
    symbols: ["itemsRouter", "NewItem"],
    content: `import { Router } from "express";
import { z } from "zod";
import * as inventory from "../services/inventory.js";

export const itemsRouter = Router();

const NewItem = z.object({
  name: z.string().min(1),
  quantity: z.number().int().positive(),
  expiresOn: z.string().date().optional(),
});

itemsRouter.get("/", async (_req, res) => {
  res.json(await inventory.listItems());
});

itemsRouter.get("/expiring", async (req, res) => {
  const days = Number(req.query.days ?? 3);
  res.json(await inventory.expiringWithin(days));
});

itemsRouter.post("/", async (req, res) => {
  const body = NewItem.parse(req.body);
  res.status(201).json(await inventory.addItem(body));
});

itemsRouter.delete("/:id", async (req, res) => {
  await inventory.removeItem(Number(req.params.id));
  res.status(204).end();
});
`,
  },
  {
    path: "src/services/inventory.ts",
    language: "TypeScript",
    purpose: "Business logic and SQL for items.",
    symbols: ["listItems", "addItem", "removeItem", "expiringWithin"],
    content: `import { pool } from "../db/pool.js";

export interface Item {
  id: number;
  name: string;
  quantity: number;
  expires_on: string | null;
}

export async function listItems(): Promise<Item[]> {
  const { rows } = await pool.query("select * from items order by name");
  return rows;
}

export async function addItem(input: { name: string; quantity: number; expiresOn?: string }) {
  const { rows } = await pool.query(
    "insert into items (name, quantity, expires_on) values ($1, $2, $3) returning *",
    [input.name, input.quantity, input.expiresOn ?? null],
  );
  return rows[0] as Item;
}

export async function removeItem(id: number) {
  await pool.query("delete from items where id = $1", [id]);
}

export async function expiringWithin(days: number): Promise<Item[]> {
  const { rows } = await pool.query(
    "select * from items where expires_on <= current_date + $1::int order by expires_on",
    [days],
  );
  return rows;
}
`,
  },
  {
    path: "src/db/pool.ts",
    language: "TypeScript",
    purpose: "Shared Postgres connection pool.",
    symbols: ["pool"],
    content: `import pg from "pg";
import { config } from "../config.js";

export const pool = new pg.Pool({
  connectionString: config.databaseUrl,
  max: 10,
});
`,
  },
  {
    path: "src/db/migrations/001_init.sql",
    language: "SQL",
    purpose: "Creates the items table.",
    symbols: ["items"],
    content: `create table if not exists items (
  id serial primary key,
  name text not null,
  quantity integer not null check (quantity > 0),
  expires_on date,
  created_at timestamptz not null default now()
);

create index if not exists items_expires_on_idx on items (expires_on);
`,
  },
  {
    path: "src/jobs/expiryDigest.ts",
    language: "TypeScript",
    purpose: "Cron job that logs a digest of items expiring in the next 3 days.",
    symbols: ["scheduleExpiryDigest", "buildDigest"],
    content: `import cron from "node-cron";
import { expiringWithin } from "../services/inventory.js";

export function buildDigest(items: { name: string; expires_on: string | null }[]) {
  if (items.length === 0) return "Nothing expires in the next 3 days.";
  return items.map((i) => "- " + i.name + " (" + i.expires_on + ")").join("\\n");
}

export function scheduleExpiryDigest(expression: string) {
  cron.schedule(expression, async () => {
    const items = await expiringWithin(3);
    // TODO: send by email; for now the digest is only logged.
    console.log(buildDigest(items));
  });
}
`,
  },
  {
    path: "test/items.test.ts",
    language: "TypeScript",
    purpose: "HTTP tests for auth and validation on /items.",
    symbols: ["items routes"],
    content: `import request from "supertest";
import { describe, it, expect } from "vitest";
import { createApp } from "../src/app.js";

describe("items routes", () => {
  const app = createApp();

  it("rejects requests without an api key", async () => {
    const res = await request(app).get("/items");
    expect(res.status).toBe(401);
  });

  it("validates new items", async () => {
    const res = await request(app)
      .post("/items")
      .set("x-api-key", process.env.API_KEY!)
      .send({ name: "", quantity: 0 });
    expect(res.status).toBe(500);
  });
});
`,
  },
];

export const pantry: Repo = {
  slug: "pantry-api",
  owner: "guidehub-samples",
  name: "pantry-api",
  description: "REST API for a shared kitchen pantry, with a daily expiry digest.",
  defaultBranch: "main",
  commitSha: "8f3c2a1d94be07c61a5e2f0d7b3c9e48a1f6d203",
  analyzedAt: "2026-12-05T16:20:00Z",
  color: "#F6B8C8",
  stack: ["TypeScript", "Express", "PostgreSQL", "zod", "node-cron", "Vitest"],
  languages: [
    { name: "TypeScript", pct: 78 },
    { name: "SQL", pct: 6 },
    { name: "JSON", pct: 10 },
    { name: "Markdown", pct: 6 },
  ],
  summary:
    "pantry-api is a small Express server that stores pantry items in Postgres and exposes CRUD endpoints under /items, protected by an API key. A cron job runs each morning and builds a digest of items expiring within three days. Configuration is validated with zod at startup, so the process fails fast when an environment variable is missing.",
  setup: [
    { label: "Configure environment", command: "cp .env.example .env", cite: { path: "README.md", find: "Copy .env.example" } },
    { label: "Install dependencies", command: "npm install", cite: { path: "README.md", find: "2. npm install" } },
    { label: "Create the database table", command: "npm run db:migrate", cite: { path: "package.json", find: '"db:migrate"' } },
    { label: "Start in watch mode", command: "npm run dev", cite: { path: "package.json", find: '"dev"' } },
    { label: "Run tests", command: "npm test", cite: { path: "package.json", find: '"test"' } },
  ],
  entryPoints: [
    { path: "src/index.ts", role: "Process start: checks the database, starts the server and schedules the digest.", cite: { path: "src/index.ts", find: "async function main", lines: 8 } },
    { path: "src/app.ts", role: "Express app factory: where every route is mounted.", cite: { path: "src/app.ts", find: "export function createApp", lines: 15 } },
    { path: "src/jobs/expiryDigest.ts", role: "Background entry: the cron callback.", cite: { path: "src/jobs/expiryDigest.ts", find: "cron.schedule", lines: 5 } },
  ],
  modules: [
    { id: "boot", name: "Boot & config", summary: "Reads env, connects, starts everything.", paths: ["src/index.ts", "src/config.ts"], dependsOn: ["http", "jobs", "db"], evidence: "inspected" },
    { id: "http", name: "HTTP layer", summary: "Express app, routes and API-key middleware.", paths: ["src/app.ts", "src/routes/items.ts", "src/routes/health.ts", "src/middleware/auth.ts"], dependsOn: ["services", "db"], evidence: "inspected" },
    { id: "jobs", name: "Scheduled jobs", summary: "Daily expiry digest on a cron.", paths: ["src/jobs/expiryDigest.ts"], dependsOn: ["services"], evidence: "inspected" },
    { id: "services", name: "Inventory service", summary: "Item queries and business rules.", paths: ["src/services/inventory.ts"], dependsOn: ["db"], evidence: "inspected" },
    { id: "db", name: "Database", summary: "Connection pool and SQL migrations.", paths: ["src/db/pool.ts", "src/db/migrations/001_init.sql"], dependsOn: [], evidence: "inspected" },
    { id: "tests", name: "Tests", summary: "Supertest checks for /items.", paths: ["test/items.test.ts"], dependsOn: ["http"], evidence: "inferred" },
  ],
  readingPath: [
    { path: "README.md", minutes: 2, teaches: "What the service is for and how to run it." },
    { path: ".env.example", minutes: 1, teaches: "The four settings the app needs." },
    { path: "src/index.ts", minutes: 2, teaches: "Startup order: database check, server, cron." },
    { path: "src/app.ts", minutes: 3, teaches: "Route map and the global error handler." },
    { path: "src/routes/items.ts", minutes: 4, teaches: "The public API surface and input validation." },
    { path: "src/services/inventory.ts", minutes: 4, teaches: "Every SQL query the API runs." },
    { path: "src/db/migrations/001_init.sql", minutes: 2, teaches: "The one table and its constraints." },
    { path: "src/jobs/expiryDigest.ts", minutes: 3, teaches: "How the daily digest is built (and what is unfinished)." },
  ],
  unknowns: [
    "The digest is only logged. A TODO says email is planned, but no mail provider is configured.",
    "No deployment files (Dockerfile, CI workflow) were found, so how it runs in production is unknown.",
    "Validation errors from zod reach the error handler without a status, so they return 500, not 400. The test expects 500, which may be unintended.",
  ],
  suggestedQuestions: [
    "How is the API key checked?",
    "Where does the expiry digest run?",
    "How do I add a new endpoint?",
    "What happens when validation fails?",
    "Is there rate limiting?",
  ],
  answers: [
    {
      keywords: ["api key"],
      question: "How is the API key checked?",
      answer:
        "The /items routes are mounted behind requireApiKey. It reads the x-api-key header and compares it with API_KEY using timingSafeEqual, returning 401 when the lengths differ or the bytes do not match. API_KEY must be at least 8 characters, enforced by the zod schema at startup. /health is not protected.",
      cites: [
        { path: "src/app.ts", find: 'app.use("/items"' },
        { path: "src/middleware/auth.ts", find: "export function requireApiKey", lines: 7 },
        { path: "src/config.ts", find: "API_KEY: z.string()" },
      ],
      confidence: "high",
    },
    {
      keywords: ["digest"],
      question: "Where does the expiry digest run?",
      answer:
        "main() calls scheduleExpiryDigest with DIGEST_CRON (07:00 daily by default). The cron callback fetches items expiring within 3 days through the inventory service and logs the digest text. Email delivery is not implemented yet: a TODO marks it.",
      cites: [
        { path: "src/index.ts", find: "scheduleExpiryDigest(config" },
        { path: "src/jobs/expiryDigest.ts", find: "export function scheduleExpiryDigest", lines: 7 },
        { path: ".env.example", find: "DIGEST_CRON" },
      ],
      confidence: "high",
    },
    {
      keywords: ["endpoint"],
      question: "How do I add a new endpoint?",
      answer:
        "Follow the items pattern: add a handler to a Router in src/routes, validate the body with a zod schema, call a function in src/services/inventory.ts for the SQL, and mount the router in createApp. Put it behind requireApiKey unless it must be public like /health.",
      cites: [
        { path: "src/routes/items.ts", find: "itemsRouter.post", lines: 4 },
        { path: "src/app.ts", find: 'app.use("/health"', lines: 2 },
      ],
      confidence: "medium",
      missingEvidence: ["The repository has no contributing guide, so this is inferred from the existing routes."],
    },
    {
      keywords: ["validation"],
      question: "What happens when validation fails?",
      answer:
        "NewItem.parse throws a ZodError. Express passes it to the error handler, which uses err.status or falls back to 500. ZodError has no status, so clients get a 500 with the error message. The test suite currently asserts 500 for invalid input.",
      cites: [
        { path: "src/routes/items.ts", find: "NewItem.parse" },
        { path: "src/app.ts", find: "const status = err.status", lines: 2 },
        { path: "test/items.test.ts", find: "toBe(500)" },
      ],
      confidence: "high",
    },
    {
      keywords: ["rate limit"],
      question: "Is there rate limiting?",
      answer: "No rate limiting appears in the indexed files. The only middleware is express.json and the API-key check.",
      cites: [{ path: "src/app.ts", find: "app.use(express.json())", lines: 4 }],
      confidence: "medium",
      missingEvidence: ["A reverse proxy could rate-limit in production, but no deployment config was found."],
    },
  ],
  files,
};
