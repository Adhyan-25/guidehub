import { pantry } from "./pantry";
import { sketchpad } from "./sketchpad";
import type { Repo } from "../types";

export const SAMPLES: Repo[] = [pantry, sketchpad];

export function findSample(owner: string, name: string): Repo | undefined {
  return SAMPLES.find((r) => r.owner.toLowerCase() === owner.toLowerCase() && r.name.toLowerCase() === name.toLowerCase());
}
