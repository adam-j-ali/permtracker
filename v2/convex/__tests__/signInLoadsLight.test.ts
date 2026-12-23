/**
 * Convex loads a function's whole file, and everything that file imports, each time it starts cold. Sign-in and the
 * hourly session refresh both start from convex/auth.ts, so an email renderer imported there costs every returning
 * person about two seconds. A part only a code email needs is loaded when one is sent (`await import`).
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";

import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..", "..");
const HEAVY = /^(react-email|react-dom|react|resend|@react-email\/|prettier)/;
// A whole import or re-export that isn't type-only. `await import(...)` has no `from`, so it's left out.
const STATIC = /^(?:import|export)\s+(?!type\b)(?:[^;"']*?\sfrom\s+)?["']([^"']+)["']/gm;

function source(from: string, spec: string): string | null {
  const base = spec.startsWith("@convex/") ? join(ROOT, "convex", spec.slice(8)) : spec.startsWith("@/") ? join(ROOT, "src", spec.slice(2)) : spec.startsWith(".") ? join(dirname(from), spec) : null;
  if (!base) return null;
  return ["", ".ts", ".tsx", "/index.ts"].map((end) => base + end).find((p) => /\.tsx?$/.test(p) && existsSync(p)) ?? null;
}

function heavyFrom(entry: string): string[] {
  const seen = new Set<string>();
  const found: string[] = [];
  const queue = [join(ROOT, entry)];
  for (let file = queue.pop(); file; file = queue.pop()) {
    if (seen.has(file)) continue;
    seen.add(file);
    for (const [, spec = ""] of readFileSync(file, "utf8").matchAll(STATIC)) {
      if (HEAVY.test(spec)) found.push(`${relative(ROOT, file)} imports ${spec}`);
      const next = source(file, spec);
      if (next) queue.push(next);
    }
  }
  return found;
}

describe("what sign-in loads", () => {
  it("reaches no email renderer or mail client", () => {
    expect(heavyFrom("convex/auth.ts")).toEqual([]);
  });

  it("would see one: the welcome email's file reaches the renderer", () => {
    expect(heavyFrom("convex/welcomeEmail.ts").length).toBeGreaterThan(0);
  });
});
