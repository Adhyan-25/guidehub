// Shapes shared by the sample data, the UI and (later) the API.
// They mirror the tables in the plan: repositories, files, chunks, guides.

/** A citation the app builds itself. Paths and lines are checked against indexed files. */
export interface Citation {
  path: string;
  start: number;
  end: number;
}

/**
 * How sample data points at evidence without hard-coding line numbers:
 * `find` is a unique substring of the line where the citation starts,
 * `lines` is how many lines it covers. `resolveCite` turns it into a Citation.
 */
export interface CiteRef {
  path: string;
  /** Unique substring of the first cited line (used by hand-written samples). */
  find?: string;
  /** Exact 1-based first line (used by the importer, which knows line numbers). */
  line?: number;
  lines?: number;
}

export interface RepoFile {
  path: string;
  language: string;
  purpose: string;
  symbols: string[];
  content: string;
}

export interface SetupStep {
  label: string;
  command: string;
  cite: CiteRef;
}

export interface EntryPoint {
  path: string;
  role: string;
  cite: CiteRef;
}

export interface Module {
  id: string;
  name: string;
  summary: string;
  paths: string[];
  dependsOn: string[];
  /** "inspected" = read from imports; "inferred" = guessed from names/layout. */
  evidence: "inspected" | "inferred";
}

export interface ReadingStep {
  path: string;
  minutes: number;
  teaches: string;
}

export interface CannedAnswer {
  /** Every keyword must appear (case-insensitive) for the answer to match. */
  keywords: string[];
  question: string;
  answer: string;
  cites: CiteRef[];
  confidence: "high" | "medium" | "low";
  missingEvidence?: string[];
}

export interface ImportStats {
  treeFiles: number;
  indexedFiles: number;
  indexedBytes: number;
  skipped: Record<string, number>;
  durationMs: number;
}

export interface Repo {
  slug: string;
  /** "sample" = built in, "github" = imported from a public repository. */
  source?: "sample" | "github";
  stats?: ImportStats;
  /** Set when a model wrote the summary, module and reading-path text (Milestone 3). */
  generatedBy?: { provider: string; model: string; at: string };
  owner: string;
  name: string;
  description: string;
  defaultBranch: string;
  commitSha: string;
  analyzedAt: string; // ISO date
  color: string; // card accent
  stack: string[];
  languages: { name: string; pct: number }[];
  summary: string;
  setup: SetupStep[];
  entryPoints: EntryPoint[];
  modules: Module[];
  readingPath: ReadingStep[];
  unknowns: string[];
  files: RepoFile[];
  answers: CannedAnswer[];
  suggestedQuestions: string[];
  /** Number of contribution spots found in the code (see lib/contribute.ts), saved at import. */
  helpCount?: number;
  /** File-level import graph: each edge cites the import line in `from`. */
  graph?: { edges: { from: string; to: string; line: number }[] };
  /** Every path in the repo tree at this commit (indexed or not), so a smart refresh can re-run analysis. */
  tree?: string[];
  /** How the latest refresh went: "incremental" re-indexed only changed files. */
  refresh?: { mode: "full" | "incremental"; from?: string; to: string; changed: number; removed: number; at: string };
}

export interface Answer {
  question: string;
  answer: string;
  citations: Citation[];
  confidence: "high" | "medium" | "low" | "none";
  missingEvidence: string[];
  source: "guide" | "retrieval" | "model" | "none";
  model?: string;
  /** How the evidence was found and checked. */
  retrieval?: {
    engine: SearchEngine;
    /** Chunks shown to the model (or to the reader). */
    excerpts: number;
    /** Citations the model returned and that passed the checks. */
    kept: number;
    /** Citations removed because they were outside the excerpts or did not match the file. */
    removed: number;
  };
}

/** bm25 / postgres-fts: keyword only. hybrid / postgres-hybrid: keyword + vector (see lib/vector.ts). */
export type SearchEngine = "bm25" | "postgres-fts" | "hybrid" | "postgres-hybrid";
