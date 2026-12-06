// Smart refresh end to end: import commit A from a local stand-in for GitHub (scripts/mock-github.mjs),
// change, remove, rename and add files in commit B, refresh, and check the stored guide and search
// index equal commit B. Uses Postgres when TEST_DATABASE_URL is set (CI), else the JSON store.
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const root = mkdtempSync(join(tmpdir(), "gh-refresh-"));
const repoDir = join(root, "clones", "acme_demo");
const port = 4700 + Math.floor(Math.random() * 200);
let server: ChildProcess;

const git = (...args: string[]) => execFileSync("git", ["-C", repoDir, "-c", "user.email=t@t", "-c", "user.name=t", ...args], { encoding: "utf8" });
const write = (files: Record<string, string>) => {
  for (const [p, c] of Object.entries(files)) {
    mkdirSync(join(repoDir, p, ".."), { recursive: true });
    writeFileSync(join(repoDir, p), c);
  }
};

beforeAll(async () => {
  mkdirSync(repoDir, { recursive: true });
  git("init", "-q", "-b", "main");
  write({
    "README.md": "# Demo\n\nA small demo service used to test refreshes of the guide.\n",
    "package.json": '{\n  "name": "demo",\n  "scripts": { "test": "vitest" }\n}\n',
    "src/index.ts": 'import { util } from "./util";\nimport { legacy } from "./old";\nexport const main = () => util() + legacy();\n',
    "src/util.ts": "export function util() {\n  return 1; // xylophone\n}\n",
    "src/old.ts": "export function legacy() {\n  return 2; // wombat\n}\n",
    "src/move.ts": "export const moved = 3; // platypus\n",
  });
  git("add", "-A");
  git("commit", "-qm", "A");
  server = spawn("node", ["scripts/mock-github.mjs", join(root, "clones"), String(port)], { stdio: ["ignore", "pipe", "inherit"] });
  await new Promise<void>((ok) => server.stdout!.on("data", (d: Buffer) => d.toString().includes("mock GitHub on") && ok()));
  const base = `http://localhost:${port}`;
  Object.assign(process.env, { GITHUB_API_URL: base, GITHUB_CODELOAD_URL: `${base}/codeload`, GITHUB_RAW_URL: `${base}/raw`, GUIDEHUB_MODEL_PROVIDER: "none", GUIDEHUB_DATA_DIR: join(root, "data") });
  if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
});

afterAll(() => {
  server?.kill();
  rmSync(root, { recursive: true, force: true });
});

describe("smart refresh", () => {
  it("re-indexes only what changed and ends up equal to the new commit", async () => {
    const { importRepo } = await import("@/lib/import/run");
    const { getStore } = await import("@/lib/store");
    const store = getStore();
    const noop = async () => {};
    const signal = AbortSignal.timeout(30_000);

    const first = await importRepo("acme", "demo", noop, signal);
    expect(first.repo.refresh?.mode).toBe("full");

    write({ "src/util.ts": "export function util() {\n  return 10; // quokka\n}\n", "src/new.ts": "export const fresh = 4; // narwhal\n" });
    rmSync(join(repoDir, "src/old.ts"));
    git("mv", "src/move.ts", "src/moved.ts");
    git("add", "-A");
    git("commit", "-qm", "B");

    const second = await importRepo("acme", "demo", noop, signal);
    expect(second.message).toMatch(/^Smart refresh/);
    expect(second.repo.refresh).toMatchObject({ mode: "incremental", changed: 3, removed: 2 });

    const saved = (await store.getRepo("acme--demo"))!;
    const tree = git("ls-files").trim().split("\n").sort();
    expect(saved.commitSha).toBe(git("rev-parse", "HEAD").trim());
    expect(saved.files.map((f) => f.path).sort()).toEqual(tree);
    for (const f of saved.files) expect(f.content).toBe(git("show", `HEAD:${f.path}`));

    const hitPaths = async (q: string) => (await store.search(saved, q, 5)).hits.map((h) => h.chunk.path);
    expect(await hitPaths("quokka")).toContain("src/util.ts");
    expect(await hitPaths("xylophone")).toEqual([]);
    expect(await hitPaths("wombat")).toEqual([]);
    expect(await hitPaths("narwhal")).toContain("src/new.ts");
    expect(await hitPaths("platypus")).toEqual(["src/moved.ts"]);
  }, 60_000);
});
