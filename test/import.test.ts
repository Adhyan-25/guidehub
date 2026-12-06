import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { analyze, firstProseLine, resolveImports, type RawFile } from "@/lib/import/analyze";
import { languageOf, skipReason } from "@/lib/import/filter";
import { readTarGz } from "@/lib/import/tar";
import { assertGrounded } from "./helpers";

// ---- tiny tar writer for tests (ustar + pax long names) ----
function header(name: string, size: number, type: string): Buffer {
  const h = Buffer.alloc(512);
  h.write(name.slice(0, 100), 0);
  h.write("0000644\0", 100);
  h.write("0000000\0", 108);
  h.write("0000000\0", 116);
  h.write(size.toString(8).padStart(11, "0") + "\0", 124);
  h.write("00000000000\0", 136);
  h.write("        ", 148);
  h.write(type, 156);
  h.write("ustar\0", 257);
  h.write("00", 263);
  let sum = 0;
  for (const b of h) sum += b;
  h.write(sum.toString(8).padStart(6, "0") + "\0 ", 148);
  return h;
}
const pad = (b: Buffer) => Buffer.concat([b, Buffer.alloc((512 - (b.length % 512)) % 512)]);
function tar(files: Record<string, string>, prefix = "owner-repo-abc1234/"): Buffer {
  const parts: Buffer[] = [];
  const g = Buffer.from("52 comment=abc1234abc1234abc1234abc1234abc1234abc1\n");
  parts.push(header("pax_global_header", g.length, "g"), pad(g));
  parts.push(header(prefix, 0, "5"));
  for (const [path, content] of Object.entries(files)) {
    const full = prefix + path;
    const data = Buffer.from(content);
    if (full.length > 100) {
      const rec = ` path=${full}\n`;
      let len = rec.length + 2;
      len = rec.length + String(len).length;
      const pax = Buffer.from(`${len}${rec}`);
      parts.push(header("PaxHeader", pax.length, "x"), pad(pax));
    }
    parts.push(header(full, data.length, "0"), pad(data));
  }
  parts.push(Buffer.alloc(1024));
  return gzipSync(Buffer.concat(parts));
}

describe("readTarGz", () => {
  it("reads files, strips the top folder, follows pax long names, skips dirs and globals", () => {
    const long = `${"deep/".repeat(25)}file.ts`;
    const entries = readTarGz(tar({ "README.md": "# hi\n", "src/a.ts": "export const a = 1;\n", [long]: "x\n" }), 1e7, { stripFirstDir: true });
    expect(entries.map((e) => e.path)).toEqual(["README.md", "src/a.ts", long]);
    expect(entries[1].data.toString()).toBe("export const a = 1;\n");
  });

  it("refuses archives that unpack past the limit", () => {
    expect(() => readTarGz(tar({ "big.txt": "x".repeat(50_000) }), 10_000)).toThrow();
  });
});

describe("skipReason", () => {
  it.each([
    ["node_modules/x/index.js", 10, "dependency or build folder"],
    ["dist/app.js", 10, "dependency or build folder"],
    ["package-lock.json", 10, "lockfile"],
    ["logo.png", 10, "binary"],
    ["app.min.js", 10, "generated"],
    ["src/huge.ts", 10_000_000, "too large"],
    ["src/ok.ts", 10, null],
  ])("%s → %s", (path, size, reason) => {
    expect(skipReason(path, size)).toBe(reason);
  });

  it("detects binary content by NUL bytes", () => {
    expect(skipReason("data.txt", 4, Buffer.from([1, 0, 2, 3]))).toBe("binary");
  });

  it("maps languages", () => {
    expect(languageOf("src/a.tsx")).toBe("TypeScript");
    expect(languageOf("Dockerfile")).toBe("Docker");
    expect(languageOf("x/y.py")).toBe("Python");
  });
});

const META = { owner: "acme", name: "shop", description: "", defaultBranch: "main", commitSha: "a".repeat(40), sizeKb: 10 };
const lang = (p: string) => languageOf(p);
const f = (path: string, content: string): RawFile => ({ path, language: lang(path), content });

const FILES: RawFile[] = [
  f("README.md", "# shop\n\nA tiny shop API used to test GuideHub's analyzer.\n\n```bash\nnpm install shop\nnpm run seed\n```\n"),
  f(
    "package.json",
    JSON.stringify({ name: "shop", main: "dist/index.js", scripts: { dev: "tsx src/index.ts", test: "vitest run" }, dependencies: { express: "4" }, devDependencies: { vitest: "1" } }, null, 2),
  ),
  f("src/index.ts", 'import { app } from "./app";\napp.listen(3000);\n'),
  f("src/app.ts", 'import express from "express";\nimport { list } from "./db/items";\nexport const app = express();\napp.get("/", list);\n'),
  f("src/db/items.ts", "// Item queries against the in-memory store.\nexport function list() {}\n"),
  f("test/app.test.ts", 'import { app } from "../src/app";\n'),
];

describe("analyze", () => {
  const repo = analyze(META, FILES, [...FILES.map((x) => x.path), "package-lock.json"], { treeFiles: 7, indexedFiles: 6, indexedBytes: 500, skipped: { lockfile: 1 } }, Date.now());

  it("resolves relative imports", () => {
    const g = resolveImports(FILES);
    expect([...g.get("src/app.ts")!]).toEqual(["src/db/items.ts"]);
    expect([...g.get("test/app.test.ts")!]).toEqual(["src/app.ts"]);
  });

  it("detects stack, setup and entry points from manifests", () => {
    expect(repo.stack).toEqual(expect.arrayContaining(["TypeScript", "Express", "Vitest"]));
    expect(repo.setup.map((s) => s.command)).toEqual(["npm install", "npm run dev", "npm test", "npm run seed"]);
    expect(repo.entryPoints[0]).toMatchObject({ path: "src/index.ts", role: 'Started by the "dev" script.' });
    expect(repo.entryPoints.map((e) => e.path)).toContain("src/index.ts");
  });

  it("does not list installing the package itself as a setup step", () => {
    expect(repo.setup.map((s) => s.command)).not.toContain("npm install shop");
  });

  it("uses the README's first sentence when GitHub has no description", () => {
    expect(repo.description).toBe("A tiny shop API used to test GuideHub's analyzer.");
    expect(firstProseLine(FILES[0])?.line).toBe(3);
  });

  it("builds modules with import-based links, code before tests", () => {
    expect(repo.modules.slice(0, 2).map((m) => m.name)).toEqual(["src", "src/db"]);
    expect(repo.modules[0].dependsOn).toEqual(["src-db"]);
    const tests = repo.modules.find((m) => m.name === "Tests")!;
    expect(tests.dependsOn.length).toBeGreaterThan(0);
  });

  it("only cites real lines and only links real files", () => {
    assertGrounded(repo);
  });

  it("reports what it could not see", () => {
    expect(repo.unknowns.join(" ")).toMatch(/1 of 7 files were not indexed \(1 lockfile\)/);
  });
});
