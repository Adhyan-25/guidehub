// Minimal tar reader for GitHub tarballs (ustar + pax + GNU long names).
// Returns regular files only. Paths drop GitHub's "<owner>-<repo>-<sha>/" prefix.

import { gunzipSync } from "node:zlib";

export interface TarEntry {
  path: string;
  size: number;
  data: Buffer;
}

const BLOCK = 512;

function str(buf: Buffer, off: number, len: number): string {
  const slice = buf.subarray(off, off + len);
  const nul = slice.indexOf(0);
  return slice.subarray(0, nul === -1 ? len : nul).toString("utf8");
}

function octal(buf: Buffer, off: number, len: number): number {
  const s = str(buf, off, len).trim();
  return s ? parseInt(s, 8) : 0;
}

function parsePax(data: Buffer): Record<string, string> {
  const out: Record<string, string> = {};
  let i = 0;
  while (i < data.length) {
    const sp = data.indexOf(0x20, i);
    if (sp === -1) break;
    const len = parseInt(data.subarray(i, sp).toString(), 10);
    if (!len) break;
    const rec = data.subarray(sp + 1, i + len - 1).toString("utf8");
    const eq = rec.indexOf("=");
    if (eq > 0) out[rec.slice(0, eq)] = rec.slice(eq + 1);
    i += len;
  }
  return out;
}

export function readTar(tar: Buffer, opts: { stripFirstDir?: boolean } = {}): TarEntry[] {
  const out: TarEntry[] = [];
  let off = 0;
  let longName: string | null = null;
  let pax: Record<string, string> = {};
  while (off + BLOCK <= tar.length) {
    const header = tar.subarray(off, off + BLOCK);
    if (header.every((b) => b === 0)) break;
    const size = octal(header, 124, 12);
    const type = String.fromCharCode(header[156] || 48);
    const prefix = str(header, 345, 155);
    let name = str(header, 0, 100);
    if (prefix) name = `${prefix}/${name}`;
    const dataStart = off + BLOCK;
    const data = tar.subarray(dataStart, dataStart + size);
    off = dataStart + Math.ceil(size / BLOCK) * BLOCK;

    if (type === "x") {
      pax = parsePax(data);
      continue;
    }
    if (type === "g") continue; // global pax header (GitHub puts the commit here)
    if (type === "L") {
      longName = str(data, 0, data.length);
      continue;
    }
    if (pax.path) name = pax.path;
    if (longName) name = longName;
    pax = {};
    longName = null;
    if (type !== "0" && type !== "\0" && type !== "7") continue; // regular files only

    let path = name;
    if (opts.stripFirstDir) path = path.split("/").slice(1).join("/");
    if (!path || path.split("/").includes("..")) continue;
    out.push({ path, size, data: Buffer.from(data) });
  }
  return out;
}

export function readTarGz(gz: Buffer, maxBytes: number, opts?: { stripFirstDir?: boolean }): TarEntry[] {
  const tar = gunzipSync(gz, { maxOutputLength: maxBytes });
  return readTar(tar, opts);
}
