// Decide which files from the tree get indexed. Everything is counted, so the
// guide can say what was skipped and why.

export const LIMITS = {
  maxTarballBytes: 40 * 1024 * 1024, // compressed download
  maxUnpackedBytes: 200 * 1024 * 1024,
  maxFileBytes: 200 * 1024,
  maxIndexedFiles: 600,
  maxIndexedBytes: 4 * 1024 * 1024,
  timeoutMs: 90_000,
};

const SKIP_DIRS = new Set([
  "node_modules", "vendor", "dist", "build", "out", ".next", ".nuxt", ".svelte-kit", "target", "coverage",
  "__pycache__", ".venv", "venv", ".git", ".idea", ".vscode", ".gradle", "Pods", "bower_components", ".turbo", ".cache",
]);

const LOCKFILES = new Set([
  "package-lock.json", "yarn.lock", "pnpm-lock.yaml", "bun.lockb", "Cargo.lock", "poetry.lock", "Gemfile.lock",
  "composer.lock", "go.sum", "Pipfile.lock", "uv.lock",
]);

const BINARY_EXT =
  /\.(png|jpe?g|gif|webp|ico|bmp|tiff?|psd|svgz|mp3|mp4|mov|avi|webm|wav|ogg|flac|pdf|zip|gz|tgz|bz2|xz|7z|rar|jar|war|class|exe|dll|so|dylib|bin|o|a|wasm|woff2?|ttf|otf|eot|ai|eps|db|sqlite|pyc|pkl|npy|parquet)$/i;
const GENERATED = /(\.min\.(js|css)$|\.map$|\.snap$|\.lock$)/i;

/** The one rule for "is this a test file", shared by the analyzer, Ask ranking and Contribute. */
export const isTestPath = (p: string) =>
  /(^|\/)(test|tests|__tests__|spec|e2e|testdata|test-d)\/|[._-](test|spec)\.[a-z]+$|(^|\/)test_[^/]*\.py$|_test\.go$/i.test(p);

export type SkipReason = "dependency or build folder" | "lockfile" | "binary" | "generated" | "too large" | "over file limit" | "over size budget";

export function skipReason(path: string, size: number, head?: Buffer): SkipReason | null {
  const parts = path.split("/");
  if (parts.slice(0, -1).some((p) => SKIP_DIRS.has(p))) return "dependency or build folder";
  const base = parts[parts.length - 1];
  if (LOCKFILES.has(base)) return "lockfile";
  if (BINARY_EXT.test(base)) return "binary";
  if (GENERATED.test(base)) return "generated";
  if (size > LIMITS.maxFileBytes) return "too large";
  if (head && head.includes(0)) return "binary"; // any NUL byte: not text (and Postgres text rejects it)
  return null;
}

const LANG: Record<string, string> = {
  ts: "TypeScript", tsx: "TypeScript", mts: "TypeScript", cts: "TypeScript",
  js: "JavaScript", jsx: "JavaScript", mjs: "JavaScript", cjs: "JavaScript",
  py: "Python", go: "Go", rs: "Rust", rb: "Ruby", java: "Java", kt: "Kotlin", swift: "Swift",
  c: "C", h: "C", cpp: "C++", cc: "C++", hpp: "C++", cs: "C#", php: "PHP", scala: "Scala",
  vue: "Vue", svelte: "Svelte", css: "CSS", scss: "SCSS", html: "HTML", md: "Markdown", mdx: "Markdown",
  json: "JSON", yml: "YAML", yaml: "YAML", toml: "TOML", sql: "SQL", sh: "Shell", bash: "Shell",
  dockerfile: "Docker", env: "Env", txt: "Text", xml: "XML", gradle: "Gradle", lua: "Lua", dart: "Dart",
};

export function languageOf(path: string): string {
  const base = path.split("/").pop()!.toLowerCase();
  if (base === "dockerfile" || base.startsWith("dockerfile.")) return "Docker";
  if (base === "makefile") return "Make";
  if (base.startsWith(".env")) return "Env";
  const ext = base.includes(".") ? base.split(".").pop()! : "";
  return LANG[ext] ?? "Text";
}
