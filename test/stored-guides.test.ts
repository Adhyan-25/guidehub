// Checks every guide saved by a real import (in .data/) against the grounding rules.
// Skipped when nothing has been imported yet.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, it } from "vitest";
import type { Repo } from "@/lib/types";
import { assertGrounded } from "./helpers";

const dir = ".data/repos";
const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".json")) : [];

describe.skipIf(!files.length)("stored guides", () => {
  it.each(files)("%s is grounded", (f) => {
    assertGrounded(JSON.parse(readFileSync(`${dir}/${f}`, "utf8")) as Repo);
  });
});
