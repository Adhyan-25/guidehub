// Turns indexed files into a guide without a model: everything here comes from
// file names, manifests, READMEs and import statements, and every claim carries
// a citation or an "inferred" label. Milestone 3 layers model-written text on top.

import { fileLines } from "../cite";
import type { CannedAnswer, CiteRef, EntryPoint, ImportStats, Module, ReadingStep, Repo, RepoFile, SetupStep } from "../types";
import { isTestPath } from "./filter";
import type { RepoMeta } from "./github";

export interface RawFile {
  path: string;
  language: string;
  content: string;
}

const PALETTE = ["#f6b8c8", "#8fa6f5", "#9fd6c6", "#f9c440", "#c3b3f2"];

export function repoSlug(owner: string, name: string) {
  return `${owner}--${name}`.toLowerCase();
}

// ---------- symbols, purpose, imports ----------

const SYMBOL_RES: RegExp[] = [
  /^\s*export\s+(?:default\s+)?(?:async\s+)?(?:function\*?|class|const|let|var|interface|type|enum)\s+([A-Za-z_$][\w$]*)/,
  /^\s*(?:async\s+)?def\s+([A-Za-z_]\w*)\s*\(/,
  /^class\s+([A-Za-z_]\w*)/,
  /^func\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)/,
  /^\s*pub\s+(?:async\s+)?(?:fn|struct|enum|trait)\s+([A-Za-z_]\w*)/,
];

export function extractSymbols(f: RawFile): string[] {
  if (!/TypeScript|JavaScript|Python|Go|Rust|Ruby|Java|Kotlin/.test(f.language)) return [];
  const out = new Set<string>();
  for (const line of fileLines(f.content)) {
    for (const re of SYMBOL_RES) {
      const m = line.match(re);
      if (m) out.add(m[1]);
    }
    if (out.size >= 12) break;
  }
  return [...out];
}

export function describeFile(f: RawFile): string {
  const lines = fileLines(f.content).slice(0, 15);
  if (f.language === "Markdown") {
    const h = lines.find((l) => /^#{1,2}\s+\S/.test(l));
    if (h) return `Docs: ${h.replace(/^#+\s*/, "").slice(0, 100)}`;
  }
  for (const l of lines) {
    const m = l.match(/^\s*(?:\/\/+|#(?!!)|\/\*\*?|\*|"""|''')\s*(.{12,140}?)\s*(?:\*\/|"""|''')?\s*$/);
    if (m && !/eslint|prettier|@ts-|copyright|license|spdx|use strict|-\*-/i.test(m[1])) return m[1];
  }
  const p = f.path.toLowerCase();
  if (isTestPath(p)) return "Tests.";
  if (/(^|\/)\.github\/workflows\//.test(p)) return "CI workflow.";
  if (/config|\.env|settings/.test(p)) return "Configuration.";
  if (/route|controller|handler|api\//.test(p)) return "Request handling.";
  if (/model|schema|migration|\.sql$/.test(p)) return "Data model.";
  if (/component|\.tsx$|\.jsx$|\.vue$|\.svelte$/.test(p)) return "UI component.";
  return "";
}

const JS_IMPORT = /(?:import\s[^'"]*?from\s*|export\s[^'"=;]*?from\s*|import\s*\(\s*|require\s*\(\s*|import\s+)['"]([^'"]+)['"]/g;
const PY_IMPORT = /^\s*(?:from\s+([.\w]+)\s+import\s*\(?([\w ,]*)|import\s+([.\w]+))/gm;

export interface ImportEdge {
  from: string;
  to: string;
  /** 1-based line of the import statement in `from`. */
  line: number;
}

/** File-level import edges with the line of each import, for JS/TS, Python, Go and Rust. */
export function importEdges(files: RawFile[], goModule: string | null = null): ImportEdge[] {
  const paths = new Set(files.map((f) => f.path));
  const edges: ImportEdge[] = [];
  const dirOf = (p: string) => p.split("/").slice(0, -1).join("/");
  const norm = (p: string) => {
    const out: string[] = [];
    for (const s of p.split("/")) {
      if (s === "..") out.pop();
      else if (s && s !== ".") out.push(s);
    }
    return out.join("/");
  };
  const tryJs = (base: string) => {
    const stripped = base.replace(/\.(js|mjs|cjs|jsx)$/, "");
    const cands = [base, ...["ts", "tsx", "js", "jsx", "mjs", "mts", "vue", "svelte"].flatMap((e) => [`${stripped}.${e}`, `${stripped}/index.${e}`])];
    return cands.find((c) => paths.has(c));
  };
  const goDirs = new Map<string, string>();
  for (const x of files) if (x.language === "Go" && !isTestPath(x.path) && !goDirs.has(dirOf(x.path))) goDirs.set(dirOf(x.path), x.path);
  const rustRoot = (p: string) => {
    const i = p.indexOf("src/");
    return i >= 0 ? p.slice(0, i + 4) : "";
  };
  const tryRs = (base: string) => [`${base}.rs`, `${base}/mod.rs`].find((c) => paths.has(c));

  for (const f of files) {
    // Count newlines forward from the last match instead of rescanning the file (Rust's second pass starts over).
    let at = 0;
    let line = 1;
    const lineAt = (index: number) => {
      if (index < at) [at, line] = [0, 1];
      for (; at < index; at++) if (f.content.charCodeAt(at) === 10) line++;
      return line;
    };
    const seen = new Set<string>();
    const add = (target: string | undefined, index: number) => {
      if (!target || target === f.path || seen.has(target)) return;
      seen.add(target);
      edges.push({ from: f.path, to: target, line: lineAt(index) });
    };
    if (/TypeScript|JavaScript|Vue|Svelte/.test(f.language)) {
      for (const m of f.content.matchAll(JS_IMPORT)) {
        const spec = m[1];
        let target: string | undefined;
        if (spec.startsWith(".")) target = tryJs(norm(`${dirOf(f.path)}/${spec}`));
        else if (spec.startsWith("@/") || spec.startsWith("~/")) target = tryJs(spec.slice(2)) ?? tryJs(`src/${spec.slice(2)}`);
        add(target, m.index ?? 0);
      }
    } else if (f.language === "Python") {
      for (const m of f.content.matchAll(PY_IMPORT)) {
        const spec = m[1] ?? m[3];
        const lead = spec.match(/^\.+/)?.[0].length ?? 0;
        let base = dirOf(f.path);
        for (let i = 1; i < lead; i++) base = dirOf(base);
        const rel = spec.slice(lead).replace(/\./g, "/");
        const roots = lead ? [base] : ["", "src"];
        const at = (m.index ?? 0) + (m[0].length - m[0].trimStart().length);
        const find = (mod: string) =>
          roots
            .flatMap((root) => [`${root ? root + "/" : ""}${mod}.py`, `${root ? root + "/" : ""}${mod}/__init__.py`])
            .map(norm)
            .find((n) => paths.has(n) && n !== f.path);
        // `from pkg import helpers` → pkg/helpers.py when helpers is a submodule, else pkg/__init__.py.
        const subs = (m[2] ?? "").split(",").map((x) => x.trim()).filter((x) => /^\w+$/.test(x)).map((x) => find(rel ? `${rel}/${x}` : x)).filter(Boolean);
        if (subs.length) for (const t of subs) add(t, at);
        else add(find(rel), at);
      }
    } else if (f.language === "Go" && goModule) {
      for (const m of f.content.matchAll(/"([^"\s]+)"/g)) {
        if (!m[1].startsWith(goModule)) continue;
        const dir = m[1].slice(goModule.length).replace(/^\//, "");
        const target = goDirs.get(dir);
        if (target && dir !== dirOf(f.path)) add(target, m.index ?? 0);
      }
    } else if (f.language === "Rust") {
      const root = rustRoot(f.path);
      const here = f.path.endsWith("/mod.rs") || /(^|\/)(lib|main)\.rs$/.test(f.path) ? dirOf(f.path) : f.path.replace(/\.rs$/, "");
      for (const m of f.content.matchAll(/^\s*(?:pub(?:\([^)]*\))?\s+)?mod\s+(\w+)\s*;/gm)) add(tryRs(`${here}/${m[1]}`), (m.index ?? 0) + (m[0].length - m[0].trimStart().length));
      for (const m of f.content.matchAll(/\buse\s+crate::(\w+)(?:::(\w+))?/g)) {
        if (!root) continue;
        add(tryRs(`${root}${m[1]}${m[2] ? `/${m[2]}` : ""}`) ?? tryRs(`${root}${m[1]}`), m.index ?? 0);
      }
    }
  }
  return edges;
}

export function resolveImports(files: RawFile[], goModule: string | null = null, edges = importEdges(files, goModule)): Map<string, Set<string>> {
  const graph = new Map<string, Set<string>>(files.map((f) => [f.path, new Set<string>()]));
  for (const e of edges) graph.get(e.from)?.add(e.to);
  return graph;
}

// ---------- helpers ----------

function lineOf(f: RawFile | undefined, test: (l: string) => boolean): number | null {
  if (!f) return null;
  const i = fileLines(f.content).findIndex(test);
  return i === -1 ? null : i + 1;
}

function cite(f: RawFile, line: number, lines = 1): CiteRef {
  const n = fileLines(f.content).length;
  return { path: f.path, line: Math.min(Math.max(1, line), n), lines: Math.max(1, Math.min(lines, n - line + 1)) };
}

function safeJson<T>(s: string | undefined): T | null {
  if (!s) return null;
  try {
    return JSON.parse(s) as T;
  } catch {
    return null;
  }
}


// ---------- stack ----------

const JS_STACK: [string, string][] = [
  ["next", "Next.js"], ["react", "React"], ["vue", "Vue"], ["svelte", "Svelte"], ["@angular/core", "Angular"], ["solid-js", "Solid"],
  ["express", "Express"], ["fastify", "Fastify"], ["koa", "Koa"], ["@nestjs/core", "NestJS"], ["hono", "Hono"],
  ["vite", "Vite"], ["webpack", "webpack"], ["tailwindcss", "Tailwind CSS"], ["prisma", "Prisma"], ["@prisma/client", "Prisma"],
  ["drizzle-orm", "Drizzle"], ["mongoose", "MongoDB"], ["pg", "PostgreSQL"], ["mysql2", "MySQL"], ["redis", "Redis"], ["ioredis", "Redis"],
  ["graphql", "GraphQL"], ["socket.io", "Socket.IO"], ["electron", "Electron"], ["jest", "Jest"], ["vitest", "Vitest"],
  ["mocha", "Mocha"], ["@playwright/test", "Playwright"], ["cypress", "Cypress"], ["zod", "zod"],
];
const PY_STACK: [RegExp, string][] = [
  [/^django\b/im, "Django"], [/^flask\b/im, "Flask"], [/^fastapi\b/im, "FastAPI"], [/^sqlalchemy\b/im, "SQLAlchemy"],
  [/^pytest\b/im, "pytest"], [/^numpy\b/im, "NumPy"], [/^pandas\b/im, "pandas"], [/^torch\b/im, "PyTorch"], [/^celery\b/im, "Celery"],
];

function detectStack(byPath: Map<string, RawFile>, allPaths: string[], langs: { name: string }[]): string[] {
  const out: string[] = [];
  const add = (s: string) => !out.includes(s) && out.push(s);
  for (const l of langs.slice(0, 2)) if (!["Markdown", "JSON", "YAML", "Text"].includes(l.name)) add(l.name);
  const pkg = safeJson<{ dependencies?: Record<string, string>; devDependencies?: Record<string, string> }>(byPath.get("package.json")?.content);
  if (pkg) {
    // Frameworks count only as runtime dependencies (a library may use Express just in its tests);
    // build and test tools count from devDependencies too.
    const DEV_OK = new Set(["Vite", "webpack", "Tailwind CSS", "Jest", "Vitest", "Mocha", "Playwright", "Cypress", "Next.js", "React", "Vue", "Svelte", "Angular", "Electron", "Prisma"]);
    for (const [d, label] of JS_STACK) {
      if (pkg.dependencies?.[d] || (DEV_OK.has(label) && pkg.devDependencies?.[d] && !pkg.dependencies)) add(label);
      else if (pkg.devDependencies?.[d] && ["Vite", "webpack", "Tailwind CSS", "Jest", "Vitest", "Mocha", "Playwright", "Cypress"].includes(label)) add(label);
    }
  }
  const py = [byPath.get("requirements.txt")?.content, byPath.get("pyproject.toml")?.content].filter(Boolean).join("\n");
  for (const [re, label] of PY_STACK) if (re.test(py) || re.test(py.replace(/^\s*"/gm, ""))) add(label);
  if (allPaths.some((p) => /(^|\/)Dockerfile$/.test(p) || p === "docker-compose.yml" || p === "compose.yaml")) add("Docker");
  if (allPaths.some((p) => p.startsWith(".github/workflows/"))) add("GitHub Actions");
  return out.slice(0, 10);
}

// ---------- setup ----------

function detectSetup(byPath: Map<string, RawFile>, allPaths: string[], selfNames: string[]): SetupStep[] {
  const steps: SetupStep[] = [];
  const seen = new Set<string>();
  const push = (label: string, command: string, c: CiteRef | null) => {
    if (!c || seen.has(command) || steps.length >= 7) return;
    seen.add(command);
    steps.push({ label, command, cite: c });
  };
  const pkgFile = byPath.get("package.json");
  const pkg = safeJson<{ scripts?: Record<string, string> }>(pkgFile?.content);
  if (pkgFile && pkg) {
    const has = (f: string) => allPaths.includes(f);
    const pm = has("pnpm-lock.yaml") ? "pnpm" : has("yarn.lock") ? "yarn" : has("bun.lockb") ? "bun" : "npm";
    push("Install dependencies", `${pm} install`, cite(pkgFile, lineOf(pkgFile, (l) => /"(dev)?[dD]ependencies"/.test(l)) ?? 1));
    const run = (s: string) => (pm === "npm" ? (s === "test" || s === "start" ? `npm ${s}` : `npm run ${s}`) : `${pm} ${s}`);
    const labels: Record<string, string> = { dev: "Start in development mode", start: "Start the app", build: "Build", test: "Run tests" };
    for (const s of ["dev", "start", "build", "test"]) {
      if (pkg.scripts?.[s]) push(labels[s], run(s), cite(pkgFile, lineOf(pkgFile, (l) => l.includes(`"${s}"`)) ?? 1));
    }
  }
  const req = byPath.get("requirements.txt");
  if (req) push("Install Python dependencies", "pip install -r requirements.txt", cite(req, 1));
  const pyproject = byPath.get("pyproject.toml");
  if (pyproject && !req) push("Install the package", "pip install -e .", cite(pyproject, lineOf(pyproject, (l) => l.startsWith("[project]") || l.startsWith("[tool.poetry]")) ?? 1));
  const manage = byPath.get("manage.py");
  if (manage) push("Run the Django server", "python manage.py runserver", cite(manage, 1));
  const gomod = byPath.get("go.mod");
  if (gomod) {
    push("Run tests", "go test ./...", cite(gomod, 1));
  }
  const cargo = byPath.get("Cargo.toml");
  if (cargo) {
    const isBin = byPath.has("src/main.rs") || /^\[\[bin\]\]/m.test(cargo.content);
    push(isBin ? "Build and run" : "Build the crate", isBin ? "cargo run" : "cargo build", cite(cargo, 1));
    push("Run tests", "cargo test", cite(cargo, 1));
  }
  const make = byPath.get("Makefile");
  if (make) {
    for (const t of ["install", "setup", "dev", "run", "build", "test"]) {
      const ln = lineOf(make, (l) => new RegExp(`^${t}\\s*:`).test(l));
      if (ln) push(`make ${t}`, `make ${t}`, cite(make, ln));
    }
  }
  const readme = [...byPath.values()].find((f) => /^readme(\.md|\.rst|\.txt)?$/i.test(f.path));
  if (readme) {
    const CMD = /^\s*\$?\s*((?:npm|npx|pnpm|yarn|bun|pip|pip3|python3?|poetry|uv|go|cargo|make|docker(?:\s+compose)?|docker-compose|bundle|rails|mvn|gradle|\.\/gradlew)\s+[^\s].{0,80})$/;
    let inFence = false;
    fileLines(readme.content).forEach((l, i) => {
      if (/^\s*```/.test(l)) inFence = !inFence;
      else if (inFence) {
        const m = l.match(CMD);
        const own = m && selfNames.some((n) => new RegExp(`\\b(install|add|get)\\b.*\\b${n.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}\\b`, "i").test(m[1]));
        if (m && !own) push("From the README", m[1].trim(), cite(readme, i + 1));
      }
    });
  }
  return steps;
}

// ---------- entry points ----------

const ENTRY_CANDIDATES: [RegExp, string][] = [
  [/^(src\/)?(index|main|server|app)\.(ts|tsx|js|mjs|cjs)$/, "Likely process or app entry, by name."],
  [/^src\/main\.(tsx|ts|jsx|js)$/, "Front-end bootstrap: mounts the app."],
  [/^app\/layout\.(tsx|jsx|js)$/, "Next.js root layout: wraps every page."],
  [/^app\/page\.(tsx|jsx|js)$/, "Next.js home page."],
  [/^pages\/_app\.(tsx|jsx|js)$/, "Next.js app wrapper."],
  [/^index\.html$/, "HTML entry loaded by the dev server."],
  [/^(manage|app|main|wsgi|asgi|run|server)\.py$/, "Python entry script."],
  [/^src\/(index|main|lib)\.rs$/, "Rust crate entry."],
  [/(^|\/)__main__\.py$/, "Python package entry (python -m)."],
  [/^main\.go$/, "Go program entry."],
  [/^cmd\/[^/]+\/main\.go$/, "Go command entry."],
  [/^src\/(main|lib)\.rs$/, "Rust crate entry."],
];

function pickExport(v: unknown): string | undefined {
  if (typeof v === "string") return v;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    for (const k of ["source", "import", "default", "require", "node"]) {
      const r = pickExport(o[k]);
      if (r) return r;
    }
  }
  return undefined;
}

/** Map a built output path (dist/index.js) back to an indexed source file when one exists. */
function sourceFor(target: string, byPath: Map<string, RawFile>): string | undefined {
  const t = target.replace(/^\.\//, "");
  if (byPath.has(t)) return t;
  const rest = t.replace(/^(dist|distribution|build|lib|out|esm|cjs)\//, "");
  for (const dir of ["src", "source", "lib", ""]) {
    for (const ext of ["ts", "tsx", "mts", "js", "mjs"]) {
      const c = `${dir ? dir + "/" : ""}${rest.replace(/\.(c|m)?js$/, "")}.${ext}`;
      if (byPath.has(c)) return c;
    }
  }
  return undefined;
}

function detectEntries(files: RawFile[], byPath: Map<string, RawFile>, goPkg: string | null): EntryPoint[] {
  const out: EntryPoint[] = [];
  const add = (path: string, role: string, c: CiteRef) => {
    if (out.length < 4 && !out.some((e) => e.path === path)) out.push({ path, role, cite: c });
  };
  const pkgFile = byPath.get("package.json");
  const pkg = safeJson<{ main?: string; exports?: unknown; scripts?: Record<string, string> }>(pkgFile?.content);
  if (pkgFile && pkg) {
    for (const key of ["dev", "start"]) {
      const cmd = pkg.scripts?.[key];
      const target = cmd?.split(/\s+/).map((t) => t.replace(/^\.\//, "")).find((t) => byPath.has(t));
      if (target) add(target, `Started by the "${key}" script.`, cite(pkgFile, lineOf(pkgFile, (l) => l.includes(`"${key}"`)) ?? 1));
    }
    const exp = pkg.exports;
    const expPath =
      typeof exp === "string" ? exp : exp && typeof exp === "object" ? pickExport((exp as Record<string, unknown>)["."] ?? exp) : undefined;
    for (const [field, target] of [["main", pkg.main], ["exports", expPath]] as const) {
      const f = target && sourceFor(target, byPath);
      if (f) add(f, `Package "${field}": what importers get${f !== target?.replace(/^\.\//, "") ? " (built from this source file)" : ""}.`, cite(pkgFile, lineOf(pkgFile, (l) => l.includes(`"${field}"`)) ?? 1));
    }
  }
  for (const [re, role] of ENTRY_CANDIDATES) {
    for (const f of files) if (re.test(f.path)) add(f.path, role, cite(f, 1, 10));
  }
  if (goPkg) {
    const f = byPath.get(`${goPkg}.go`) ?? byPath.get("doc.go");
    if (f) add(f.path, "Go library: the file named after the package, usually its main API.", cite(f, 1, 10));
  }
  for (const f of files) {
    if (/^(src\/)?[^/]+\/__init__\.py$/.test(f.path) && !isTestPath(f.path)) add(f.path, "Python package root: what `import` loads.", cite(f, 1, 10));
  }
  return out;
}

// ---------- modules ----------

function moduleKey(path: string): string {
  if (isTestPath(path)) return "tests";
  const parts = path.split("/");
  if (parts.length === 1) return "(root)";
  if (["src", "lib", "app", "packages", "pkg", "internal", "cmd", "apps"].includes(parts[0]) && parts.length > 2) return `${parts[0]}/${parts[1]}`;
  return parts[0];
}

function buildModules(files: RawFile[], graph: Map<string, Set<string>>): Module[] {
  const code = files.filter((f) => !["Markdown", "Text", "JSON", "YAML", "TOML", "Env"].includes(f.language) || f.path.split("/").length > 1);
  const groups = new Map<string, string[]>();
  for (const f of code) {
    const k = moduleKey(f.path);
    groups.set(k, [...(groups.get(k) ?? []), f.path]);
  }
  const rank = (k: string) => (k === "tests" ? 1 : /^(docs?|site|website|examples?|\.github|\.devcontainer|media|assets|scripts|test-d|benches?)$/.test(k) ? 2 : 0);
  let keys = [...groups.keys()].sort((a, b) => rank(a) - rank(b) || groups.get(b)!.length - groups.get(a)!.length);
  if (keys.length > 9) {
    const rest = keys.slice(8);
    rest.sort();
    groups.set("(other)", rest.flatMap((k) => groups.get(k)!));
    keys = [...keys.slice(0, 8), "(other)"];
  }
  const id = (k: string) => k.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") || "root";
  const keyOf = new Map<string, string>();
  for (const k of keys) for (const p of groups.get(k)!) keyOf.set(p, k);
  return keys.map((k) => {
    const paths = groups.get(k)!;
    const deps = new Set<string>();
    for (const p of paths) for (const d of graph.get(p) ?? []) {
      const dk = keyOf.get(d);
      if (dk && dk !== k) deps.add(id(dk));
    }
    const langs = [...new Set(paths.map((p) => files.find((f) => f.path === p)!.language))].slice(0, 2).join(", ");
    const name = k === "(root)" ? "Root files" : k === "(other)" ? "Other folders" : k === "tests" ? "Tests" : k;
    return {
      id: id(k),
      name,
      summary: `${paths.length} file${paths.length > 1 ? "s" : ""}${langs ? ` · ${langs}` : ""}${deps.size ? "" : " · no outgoing imports found"}`,
      paths,
      dependsOn: [...deps],
      evidence: deps.size ? "inspected" : "inferred",
    } satisfies Module;
  });
}

// ---------- reading path ----------

function buildReadingPath(files: RawFile[], byPath: Map<string, RawFile>, entries: EntryPoint[], graph: Map<string, Set<string>>): ReadingStep[] {
  const steps: ReadingStep[] = [];
  const minutes = (p: string) => Math.min(8, 1 + Math.ceil(fileLines(byPath.get(p)!.content).length / 45));
  const add = (path: string, teaches: string) => {
    if (steps.length < 8 && byPath.has(path) && !steps.some((s) => s.path === path)) steps.push({ path, minutes: minutes(path), teaches });
  };
  const readme = files.find((f) => /^readme(\.md|\.rst|\.txt)?$/i.test(f.path));
  if (readme) add(readme.path, "What the project is for and how to run it.");
  for (const m of ["package.json", "pyproject.toml", "requirements.txt", "go.mod", "Cargo.toml"]) if (byPath.has(m)) add(m, "Dependencies and the commands you will run.");
  for (const e of entries.slice(0, 2)) add(e.path, "Where execution starts.");
  const inbound = new Map<string, number>();
  for (const deps of graph.values()) for (const d of deps) inbound.set(d, (inbound.get(d) ?? 0) + 1);
  const hubs = [...inbound.entries()].filter(([p]) => !isTestPath(p)).sort((a, b) => b[1] - a[1]);
  for (const [p, n] of hubs.slice(0, 4)) add(p, `Imported by ${n} other file${n > 1 ? "s" : ""}: shared code much of the repo relies on.`);
  if (steps.length < 6) {
    const code = files
      .filter((f) => /TypeScript|JavaScript|Python|Go|Rust|Ruby|Java|Kotlin|C|C\+\+|C#|PHP|Swift/.test(f.language) && !isTestPath(f.path))
      .filter((f) => !/^(docs?|site|examples?|scripts|\.github)\//.test(f.path))
      .sort((a, b) => b.content.length - a.content.length);
    for (const f of code.slice(0, 6 - steps.length)) add(f.path, "One of the largest source files: much of the logic lives here.");
  }
  const test = files.find((f) => isTestPath(f.path) && /TypeScript|JavaScript|Python|Go|Rust/.test(f.language));
  if (test) add(test.path, "How the code is expected to behave.");
  return steps;
}

/** First real sentence of a README: skips headings, badges, HTML and blank lines. */
export function firstProseLine(f: RawFile): { text: string; line: number } | null {
  const lines = fileLines(f.content);
  for (let i = 0; i < Math.min(lines.length, 60); i++) {
    const l = lines[i].trim();
    const under = (lines[i + 1] ?? "").trim();
    if (!l || /^(#|!\[|\[!\[|<|>|\||```|=+$|-+$|\*\*?\s*$)/.test(l) || /^(=+|-+)$/.test(under) || /<img|<\/?[a-z]+[\s>]|^\[/i.test(l) || l.length < 25) continue;
    const text = l.replace(/&[a-z]+;/g, " ").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/[*_`]/g, "");
    return { text: text.length > 220 ? `${text.slice(0, 217)}…` : text, line: i + 1 };
  }
  return null;
}

// ---------- the guide ----------

export function analyze(meta: RepoMeta, raw: RawFile[], allPaths: string[], stats: Omit<ImportStats, "durationMs">, startedAt: number): Repo {
  const byPath = new Map(raw.map((f) => [f.path, f]));
  const files: RepoFile[] = raw.map((f) => ({ ...f, purpose: describeFile(f), symbols: extractSymbols(f) }));
  const goModule = byPath.get("go.mod")?.content.match(/^module\s+(\S+)/m)?.[1] ?? null;
  const edges = importEdges(raw, goModule);
  const graph = resolveImports(raw, goModule, edges);

  const bytes = new Map<string, number>();
  for (const f of raw) bytes.set(f.language, (bytes.get(f.language) ?? 0) + f.content.length);
  const total = [...bytes.values()].reduce((a, b) => a + b, 0) || 1;
  let languages = [...bytes.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([name, b]) => ({ name, pct: Math.round((b / total) * 100) }))
    .filter((l) => l.pct >= 2)
    .slice(0, 6);
  if (!languages.length) languages = [{ name: "Text", pct: 100 }];

  const stack = detectStack(byPath, allPaths, languages);
  const pkgName = safeJson<{ name?: string }>(byPath.get("package.json")?.content)?.name;
  const setup = detectSetup(byPath, allPaths, [meta.name, ...(pkgName ? [pkgName] : []), ...(goModule ? [goModule] : [])]);
  const entryPoints = detectEntries(raw, byPath, goModule ? goModule.split("/").pop()!.replace(/^go-/, "") : null);
  const modules = buildModules(raw, graph);
  const readingPath = buildReadingPath(raw, byPath, entryPoints, graph);
  const hasReadme = raw.some((f) => /^readme/i.test(f.path));
  const tests = raw.filter((f) => isTestPath(f.path));

  const unknowns: string[] = [
    "This guide was assembled from file names, manifests and import statements without a model. Descriptions are short on purpose; Milestone 3 adds written explanations.",
  ];
  if (!hasReadme) unknowns.push("No README was found at the repository root.");
  if (!tests.length) unknowns.push("No test files were found.");
  if (!allPaths.some((p) => p.startsWith(".github/workflows/"))) unknowns.push("No GitHub Actions workflow was found, so how changes are checked is unknown.");
  if (!entryPoints.length) unknowns.push("No entry point could be identified from manifests or common file names.");
  const skippedTotal = Object.values(stats.skipped).reduce((a, b) => a + b, 0);
  if (skippedTotal)
    unknowns.push(
      `${skippedTotal} of ${stats.treeFiles} files were not indexed (${Object.entries(stats.skipped)
        .map(([k, v]) => `${v} ${k}`)
        .join(", ")}). Answers cannot cite them.`,
    );
  unknowns.push("Module links follow static imports only; dynamic imports, dependency injection and framework conventions are not traced.");

  const topLang = languages.find((l) => !["Markdown", "JSON", "YAML", "Text"].includes(l.name))?.name ?? languages[0].name;
  const readmeFile = raw.find((f) => /^readme(\.md|\.rst|\.txt)?$/i.test(f.path));
  const readmeLine = readmeFile ? firstProseLine(readmeFile) : null;
  const description = meta.description || readmeLine?.text || "";
  const summary = [
    description ? `${description.replace(/\.?$/, ".")}` : `${meta.name} has no GitHub description and no README introduction.`,
    `GuideHub indexed ${stats.indexedFiles} files, mostly ${topLang}${stack.length > 1 ? `, and detected ${stack.filter((s) => s !== topLang).slice(0, 4).join(", ")}` : ""}.`,
    entryPoints.length ? `Execution most likely starts in ${entryPoints[0].path}.` : "",
    modules.length ? `The code is grouped into ${modules.length} areas, the largest being ${modules[0].name}.` : "",
  ]
    .filter(Boolean)
    .join(" ");

  const answers: CannedAnswer[] = [];
  if (setup.length)
    answers.push({
      keywords: ["run"],
      question: "How do I run it?",
      answer: `Detected steps: ${setup.map((s) => s.command).join(", then ")}. Each one links to the manifest or README line it came from.`,
      cites: setup.map((s) => s.cite).slice(0, 5),
      confidence: "medium",
      missingEvidence: ["Required environment variables or services may not be listed in these files."],
    });
  if (entryPoints.length)
    answers.push({
      keywords: ["start"],
      question: "Where does it start?",
      answer: entryPoints.map((e) => `${e.path}: ${e.role}`).join(" "),
      cites: entryPoints.map((e) => e.cite),
      confidence: entryPoints.some((e) => e.role.startsWith("Started by")) ? "high" : "medium",
    });
  const testStep = setup.find((s) => /test/.test(s.command));
  if (tests.length || testStep)
    answers.push({
      keywords: ["test"],
      question: "How are tests run?",
      answer: `${testStep ? `Run ${testStep.command}.` : "No test command was found in the manifests."} ${tests.length} test file${tests.length === 1 ? "" : "s"} found${tests.length ? `, for example ${tests[0].path}` : ""}.`,
      cites: [...(testStep ? [testStep.cite] : []), ...tests.slice(0, 2).map((t) => cite(t, 1, 8))],
      confidence: testStep ? "high" : "low",
    });

  return {
    graph: { edges: edges.slice(0, 4000) },
    slug: repoSlug(meta.owner, meta.name),
    source: "github",
    owner: meta.owner,
    name: meta.name,
    description: description || `${meta.owner}/${meta.name}`,
    defaultBranch: meta.defaultBranch,
    commitSha: meta.commitSha,
    analyzedAt: new Date().toISOString(),
    color: PALETTE[[...meta.name].reduce((a, c) => a + c.charCodeAt(0), 0) % PALETTE.length],
    stack,
    languages,
    summary,
    setup,
    entryPoints,
    modules,
    readingPath,
    unknowns,
    files,
    answers,
    suggestedQuestions: [...answers.map((a) => a.question), ...modules.slice(0, 2).filter((m) => !m.name.includes(" ")).map((m) => `What is in ${m.name}?`)],
    stats: { ...stats, durationMs: Date.now() - startedAt },
  };
}
