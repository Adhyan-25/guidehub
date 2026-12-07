// A stand-in for api.github.com + codeload.github.com, backed by local git clones.
// Useful offline, in CI, or where GitHub's API is blocked but git clones work.
//
//   git clone --depth 1 https://github.com/expressjs/cors ./clones/expressjs_cors
//   node scripts/mock-github.mjs ./clones 4555
//   GITHUB_API_URL=http://localhost:4555 GITHUB_CODELOAD_URL=http://localhost:4555/codeload npm run dev
//
// Folder names are "<owner>_<repo>". Serves real file contents at the clone's HEAD.
// Issues: put a GitHub-shaped array in "<owner>_<repo>.issues.json" next to the clone (optional).

import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { createServer } from "node:http";
import { join, resolve } from "node:path";

const root = resolve(process.argv[2] ?? "clones");
const port = Number(process.argv[3] ?? 4555);

const find = (owner, name) => {
  const want = `${owner}_${name}`.toLowerCase();
  const dir = readdirSync(root).find((d) => d.toLowerCase() === want);
  return dir && existsSync(join(root, dir, ".git")) ? join(root, dir) : null;
};
const git = (dir, ...args) => execFileSync("git", ["-C", dir, ...args], { encoding: "utf8" }).trim();
// Sends an ETag like GitHub does and answers 304 when the client already has this body.
const json = (res, status, body, req) => {
  const text = JSON.stringify(body);
  const etag = `W/"${createHash("sha1").update(text).digest("hex").slice(0, 16)}"`;
  if (req && status === 200 && req.headers["if-none-match"] === etag) {
    res.writeHead(304, { ETag: etag });
    return res.end();
  }
  res.writeHead(status, { "Content-Type": "application/json", ETag: etag });
  res.end(text);
};

createServer((req, res) => {
  const parts = decodeURIComponent(new URL(req.url, "http://x").pathname).split("/").filter(Boolean);
  console.log(req.method, req.url);
  // OAuth (for testing "Sign in with GitHub" offline). The user is MOCK_GITHUB_USER (default "octo-tester");
  // they have push access to repos whose owner matches their login. Point GITHUB_OAUTH_URL here too.
  const login = process.env.MOCK_GITHUB_USER ?? "octo-tester";
  if (parts[0] === "login" && parts[2] === "authorize") {
    const u = new URL(req.url, "http://x");
    const back = new URL(u.searchParams.get("redirect_uri"));
    back.searchParams.set("code", "mock-code");
    back.searchParams.set("state", u.searchParams.get("state") ?? "");
    res.writeHead(302, { Location: back.toString() });
    return res.end();
  }
  if (parts[0] === "login" && parts[2] === "access_token") return json(res, 200, { access_token: `mock-token-${login}`, token_type: "bearer", scope: "" });
  if (parts[0] === "user" && parts.length === 1) {
    if (!req.headers.authorization) return json(res, 401, { message: "Requires authentication" });
    return json(res, 200, { id: 1, login, name: "Octo Tester", avatar_url: `https://github.com/${login}.png` });
  }
  if (parts[0] === "users" && parts[2] === "repos") return json(res, 200, [{ language: "Go" }, { language: "Go" }, { language: "TypeScript" }, { language: "Rust", fork: true }], req);

  // Search: every clone counts as a match (no ranking); issues come from the *.issues.json files.
  if (parts[0] === "search") {
    const clones = readdirSync(root).filter((d) => existsSync(join(root, d, ".git")));
    const split = (d) => [d.slice(0, d.indexOf("_")), d.slice(d.indexOf("_") + 1)];
    if (parts[1] === "repositories") {
      const items = clones.map((d) => {
        const [owner, name] = split(d);
        return { name, owner: { login: owner }, description: `Local clone of ${owner}/${name}`, language: null, stargazers_count: 1234,
          forks_count: 56, open_issues_count: 7, topics: [], pushed_at: git(join(root, d), "log", "-1", "--format=%cI"), html_url: `https://github.com/${owner}/${name}` };
      });
      return json(res, 200, { total_count: items.length, items }, req);
    }
    if (parts[1] === "issues") {
      const items = clones.flatMap((d) => {
        const f = join(root, `${d}.issues.json`);
        if (!existsSync(f)) return [];
        const [owner, name] = split(d);
        return JSON.parse(readFileSync(f, "utf8")).map((i) => ({ ...i, repository_url: `https://api.github.com/repos/${owner}/${name}`, created_at: i.updated_at }));
      });
      return json(res, 200, { total_count: items.length, items }, req);
    }
  }
  if (parts[0] === "repos" && parts.length >= 3) {
    const dir = find(parts[1], parts[2]);
    if (!dir) return json(res, 404, { message: "Not Found" });
    const branch = git(dir, "rev-parse", "--abbrev-ref", "HEAD");
    if (parts.length === 3) {
      const kb = Math.round(Number(git(dir, "count-objects", "-v").match(/size-pack: (\d+)/)?.[1] ?? 0));
      // Stars/forks can't come from a clone: fixed numbers so the live UI has something to show.
      const pushed = git(dir, "log", "-1", "--format=%cI");
      return json(res, 200, { private: false, name: parts[2], owner: { login: parts[1] }, default_branch: branch, size: kb, description: null,
        stargazers_count: 1234, forks_count: 56, subscribers_count: 21, open_issues_count: 7, pushed_at: pushed, topics: [],
        permissions: req.headers.authorization ? { admin: false, push: parts[1].toLowerCase() === login.toLowerCase(), pull: true } : undefined }, req);
    }
    if (parts[3] === "commits") return json(res, 200, { sha: git(dir, "rev-parse", "HEAD") }, req);
    if (parts[3] === "git" && parts[4] === "trees") {
      // "<mode> <type> <sha> <size>\t<path>" per line
      const tree = git(dir, "ls-tree", "-r", "-l", parts[5]).split("\n").filter(Boolean).map((l) => {
        const [info, path] = l.split("\t");
        const [, type, , size] = info.split(/\s+/);
        return { path, type, size: Number(size) || 0 };
      });
      return json(res, 200, { tree, truncated: false }, req);
    }
    if (parts[3] === "compare") {
      const [base, head] = parts.slice(4).join("/").split("...");
      try {
        const out = git(dir, "diff", "--name-status", "-M", base, head);
        const map = { A: "added", D: "removed", M: "modified", R: "renamed", C: "copied", T: "changed" };
        const files = out ? out.split("\n").map((l) => {
          const [st, a, b] = l.split("\t");
          return st[0] === "R" ? { filename: b, previous_filename: a, status: "renamed" } : { filename: a, status: map[st[0]] ?? "modified" };
        }) : [];
        return json(res, 200, { status: "ahead", files }, req);
      } catch {
        return json(res, 404, { message: "No common ancestor" });
      }
    }
    // Issues can't come from a clone: serve <clones>/<owner>_<repo>.issues.json if present, else none.
    if (parts[3] === "issues") {
      const f = `${dir}.issues.json`;
      return json(res, 200, existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : [], req);
    }
  }
  // raw.githubusercontent.com stand-in: /raw/<owner>/<repo>/<sha>/<path>
  if (parts[0] === "raw" && parts.length >= 5) {
    const dir = find(parts[1], parts[2]);
    if (!dir) return json(res, 404, { message: "Not Found" });
    try {
      const buf = execFileSync("git", ["-C", dir, "show", `${parts[3]}:${parts.slice(4).join("/")}`]);
      res.writeHead(200, { "Content-Type": "text/plain" });
      return res.end(buf);
    } catch {
      return json(res, 404, { message: "Not Found" });
    }
  }
  if (parts[0] === "codeload" && parts[3] === "tar.gz") {
    const dir = find(parts[1], parts[2]);
    if (!dir) return json(res, 404, { message: "Not Found" });
    res.writeHead(200, { "Content-Type": "application/x-gzip" });
    const sha = git(dir, "rev-parse", "HEAD");
    const p = spawn("git", ["-C", dir, "archive", "--format=tar.gz", `--prefix=${parts[1]}-${parts[2]}-${sha.slice(0, 7)}/`, "HEAD"]);
    return p.stdout.pipe(res);
  }
  json(res, 404, { message: "Not Found" });
}).listen(port, () => console.log(`mock GitHub on http://localhost:${port} serving ${root}`));
