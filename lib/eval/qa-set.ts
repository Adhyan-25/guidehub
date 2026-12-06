// Q&A retrieval eval set. Each question lists the files a correct answer must cite
// (any one of them counts). `expect: []` means the repo has no answer: retrieval should
// come back weak so GuideHub says "no evidence" instead of guessing.
// Questions for real repos were written by reading those repos at the commits imported
// on 2026-12-06; they only run when that guide is in .data/.

export interface QaCase {
  q: string;
  expect: string[];
}

export const QA_SET: Record<string, QaCase[]> = {
  "pantry-api": [
    { q: "How is the API key checked?", expect: ["src/middleware/auth.ts"] },
    { q: "Which SQL query finds items that expire soon?", expect: ["src/services/inventory.ts"] },
    { q: "When does the daily digest run?", expect: ["src/jobs/expiryDigest.ts", "src/index.ts", ".env.example"] },
    { q: "What columns does the items table have?", expect: ["src/db/migrations/001_init.sql"] },
    { q: "How are environment variables validated at startup?", expect: ["src/config.ts"] },
    { q: "What happens when the request body is invalid?", expect: ["src/routes/items.ts", "src/app.ts"] },
    { q: "How many database connections does the pool open?", expect: ["src/db/pool.ts"] },
    { q: "Is there a health check endpoint?", expect: ["src/routes/health.ts"] },
    { q: "kubernetes helm ingress", expect: [] },
  ],
  sketchpad: [
    { q: "How does undo work?", expect: ["src/canvas/useStrokes.ts", "src/App.tsx"] },
    { q: "What localStorage key stores the sketch?", expect: ["src/storage/localSave.ts"] },
    { q: "Which colors are in the palette?", expect: ["src/tools/palette.ts"] },
    { q: "How are pointer events turned into strokes?", expect: ["src/canvas/Canvas.tsx"] },
    { q: "Where is the React root mounted?", expect: ["src/main.tsx", "index.html"] },
    { q: "oauth login with google", expect: [] },
  ],
  "expressjs--cors": [
    { q: "How are preflight OPTIONS requests handled?", expect: ["lib/index.js"] },
    { q: "How is the request origin checked against the allowed origins?", expect: ["lib/index.js"] },
    { q: "How do I enable credentials?", expect: ["lib/index.js", "README.md"] },
  ],
  "spf13--cobra": [
    { q: "How are persistent flags inherited by subcommands?", expect: ["command.go"] },
    { q: "How does bash completion work?", expect: ["bash_completions.go", "bash_completionsV2.go", "completions.go"] },
    { q: "How are positional arguments validated, for example ExactArgs?", expect: ["args.go"] },
    { q: "How do mutually exclusive flag groups work?", expect: ["flag_groups.go"] },
  ],
  "sindresorhus--ky": [
    { q: "How does retry work after a failed request?", expect: ["source/core/Ky.ts", "source/core/retry-timing.ts", "source/types/retry.ts"] },
    { q: "How is the request timeout implemented?", expect: ["source/utils/timeout.ts", "source/core/Ky.ts"] },
    { q: "What is the default retry limit?", expect: ["source/utils/normalize.ts", "source/core/constants.ts", "source/types/retry.ts"] },
  ],
  "pallets--itsdangerous": [
    { q: "How does the timestamp signer check max_age?", expect: ["src/itsdangerous/timed.py"] },
    { q: "Which digest method does the signer use by default?", expect: ["src/itsdangerous/signer.py"] },
    { q: "How does URL safe serialization compress the payload?", expect: ["src/itsdangerous/url_safe.py"] },
  ],
  "dtolnay--anyhow": [
    { q: "How does the bail macro work?", expect: ["src/macros.rs"] },
    { q: "How is context attached to an error?", expect: ["src/context.rs"] },
    { q: "How is a backtrace captured?", expect: ["src/backtrace.rs", "src/error.rs"] },
  ],
};

/**
 * Vague questions: paraphrased without the code's own words, so keyword search alone tends to miss.
 * Written before tuning the vector search, and used to decide whether it earns its place.
 */
export const VAGUE_SET: Record<string, QaCase[]> = {
  "pantry-api": [
    { q: "How do clients prove who they are?", expect: ["src/middleware/auth.ts"] },
    { q: "Where is the database schema?", expect: ["src/db/migrations/001_init.sql"] },
    { q: "What runs on a schedule?", expect: ["src/jobs/expiryDigest.ts"] },
    { q: "Where are settings read from the environment?", expect: ["src/config.ts"] },
  ],
  sketchpad: [
    { q: "How is a drawing kept after reload?", expect: ["src/storage/localSave.ts"] },
    { q: "Where does the user pick a colour?", expect: ["src/tools/palette.ts"] },
  ],
  "sindresorhus--ky": [
    { q: "What happens when the server is slow to answer?", expect: ["source/utils/timeout.ts", "source/errors/TimeoutError.ts", "source/core/Ky.ts"] },
    { q: "How are failed requests attempted again?", expect: ["source/core/Ky.ts", "source/core/retry-timing.ts", "source/types/retry.ts"] },
    { q: "Which errors can be thrown?", expect: ["source/errors/HTTPError.ts", "source/errors/KyError.ts", "source/errors/NetworkError.ts", "source/errors/TimeoutError.ts", "source/errors/ForceRetryError.ts", "source/errors/NonError.ts", "source/errors/ResponseSizeError.ts", "source/errors/SchemaValidationError.ts"] },
  ],
  "spf13--cobra": [
    { q: "How do I generate shell autocomplete scripts?", expect: ["completions.go", "bash_completions.go", "bash_completionsV2.go", "zsh_completions.go", "fish_completions.go", "powershell_completions.go", "shell_completions.go"] },
    { q: "How are man pages produced?", expect: ["doc/man_docs.go"] },
    { q: "How do I make some options required together?", expect: ["flag_groups.go"] },
  ],
  "pallets--itsdangerous": [
    { q: "How is tampering detected?", expect: ["src/itsdangerous/signer.py", "src/itsdangerous/exc.py"] },
    { q: "How do tokens expire?", expect: ["src/itsdangerous/timed.py"] },
  ],
  "dtolnay--anyhow": [
    { q: "How do I add extra information to a failure?", expect: ["src/context.rs"] },
    { q: "How do I return early with a message?", expect: ["src/macros.rs"] },
  ],
};
