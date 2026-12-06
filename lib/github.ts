// URL validation for the import box. Only github.com is allowed (host allowlist),
// and the result is a normalized owner/name pair.

export type ParsedRepo = { ok: true; owner: string; name: string } | { ok: false; error: string };

const NAME = /^[A-Za-z0-9_.-]{1,100}$/;
const OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;

export function parseGitHubUrl(input: string): ParsedRepo {
  const raw = input.trim();
  if (!raw) return { ok: false, error: "Paste a GitHub repository URL." };

  // Accept "owner/name" shorthand.
  let candidate = raw;
  if (/^[^/\s:]+\/[^/\s]+$/.test(raw) && !raw.includes(".com")) {
    candidate = `https://github.com/${raw}`;
  } else if (/^github\.com\//i.test(raw)) {
    candidate = `https://${raw}`;
  } else if (/^git@github\.com:/i.test(raw)) {
    candidate = `https://github.com/${raw.slice("git@github.com:".length)}`;
  }

  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return { ok: false, error: "That does not look like a URL." };
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return { ok: false, error: "Use an https://github.com link." };
  }
  const host = url.hostname.toLowerCase();
  if (host !== "github.com" && host !== "www.github.com") {
    return { ok: false, error: "Only public github.com repositories are supported." };
  }

  const parts = url.pathname.split("/").filter(Boolean);
  if (parts.length < 2) return { ok: false, error: "Include both the owner and the repository name." };
  const owner = parts[0];
  const name = parts[1].replace(/\.git$/i, "");
  if (!OWNER.test(owner) || !NAME.test(name) || name === "." || name === "..") {
    return { ok: false, error: "The owner or repository name has characters GitHub does not allow." };
  }
  return { ok: true, owner, name };
}
