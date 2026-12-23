/**
 * What a Convex file loads each time it starts cold: every whole import it reaches, read from the source. A type-only
 * import and `await import(...)` load nothing at the start, so they're left out.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";

export const ROOT = join(__dirname, "..");
const STATIC = /^(?:import|export)\s+(?!type\b)(?:[^;"']*?\sfrom\s+)?["']([^"']+)["']/gm;

function source(from: string, spec: string): string | null {
  const base = spec.startsWith("@convex/") ? join(ROOT, "convex", spec.slice(8)) : spec.startsWith("@/") ? join(ROOT, "src", spec.slice(2)) : spec.startsWith(".") ? join(dirname(from), spec) : null;
  if (!base) return null;
  return ["", ".ts", ".tsx", "/index.ts"].map((end) => base + end).find((p) => /\.tsx?$/.test(p) && existsSync(p)) ?? null;
}

/** "<file> imports <package or file>" for everything `entry` reaches whose import, or resolved path, matches `heavy`. */
export function reaches(entry: string, heavy: RegExp): string[] {
  const seen = new Set<string>();
  const found: string[] = [];
  const queue = [join(ROOT, entry)];
  for (let file = queue.pop(); file; file = queue.pop()) {
    if (seen.has(file)) continue;
    seen.add(file);
    for (const [, spec = ""] of readFileSync(file, "utf8").matchAll(STATIC)) {
      const next = source(file, spec);
      if (heavy.test(next ? relative(ROOT, next) : spec)) found.push(`${relative(ROOT, file)} imports ${spec}`);
      if (next) queue.push(next);
    }
  }
  return found;
}
