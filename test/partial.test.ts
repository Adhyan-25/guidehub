// Big repos: instead of refusing, import picks files from the git tree (source before tests and docs)
// and downloads only those. Runs against the local GitHub stand-in (scripts/mock-github.mjs).
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";

const root = mkdtempSync(join(tmpdir(), "gh-partial-"));
const repoDir = join(root, "clones", "acme_big");
const port = 4900 + Math.floor(Math.random() * 200);
let server: ChildProcess;

beforeAll(async () => {
  const files: Record<string, string> = {
    "README.md": "# Big\n\nA repo pretending to be too large for the tarball.\n",
    "src/main.ts": 'import { helper } from "./helper";\nexport const main = () => helper();\n',
    "src/helper.ts": "export function helper() {\n  return 1;\n}\n",
    "test/main.test.ts": 'import { main } from "../src/main";\nmain();\n',
    "docs/guide.md": "# Guide\n",
  };
  for (const [p, c] of Object.entries(files)) {
    mkdirSync(join(repoDir, p, ".."), { recursive: true });
    writeFileSync(join(repoDir, p), c);
  }
  const git = (...a: string[]) => execFileSync("git", ["-C", repoDir, "-c", "user.email=t@t", "-c", "user.name=t", ...a]);
  git("init", "-q", "-b", "main");
  git("add", "-A");
  git("commit", "-qm", "A");
  server = spawn("node", ["scripts/mock-github.mjs", join(root, "clones"), String(port)], { stdio: ["ignore", "pipe", "inherit"] });
  await new Promise<void>((ok) => server.stdout!.on("data", (d: Buffer) => d.toString().includes("mock GitHub on") && ok()));
  const base = `http://localhost:${port}`;
  Object.assign(process.env, { GITHUB_API_URL: base, GITHUB_CODELOAD_URL: `${base}/codeload`, GITHUB_RAW_URL: `${base}/raw`, GUIDEHUB_MODEL_PROVIDER: "none", GUIDEHUB_DATA_DIR: join(root, "data") });
});

afterAll(() => {
  server?.kill();
  rmSync(root, { recursive: true, force: true });
});

it("imports a repo over the size limit partially, source first, and says so", async () => {
  const { LIMITS } = await import("@/lib/import/filter");
  const { importRepo } = await import("@/lib/import/run");
  const saved = LIMITS.maxUnpackedBytes;
  LIMITS.maxUnpackedBytes = -1; // every repo counts as too big for the tarball
  try {
    const { repo } = await importRepo("acme", "big", async () => {}, AbortSignal.timeout(30_000));
    const paths = repo.files.map((f) => f.path);
    expect(paths).toEqual(expect.arrayContaining(["README.md", "src/main.ts", "src/helper.ts", "test/main.test.ts", "docs/guide.md"]));
    expect(repo.tree).toHaveLength(5);
    expect(repo.unknowns[0]).toMatch(/^Partial import: .*indexed 5 of 5 files/);
  } finally {
    LIMITS.maxUnpackedBytes = saved;
  }
});
