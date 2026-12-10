/**
 * Counting a saved case is on by default for accounts made from Dec 10 2026, keyed on the account (userDefaults.ts).
 * Every path that makes a profile has to hand buildDefaultProfile the account's creation time, or the default silently
 * doesn't apply: three sign-in paths, the calendar's and the test user's left it out until Dec 10 2026.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const DIR = join(__dirname, "..", "..");

describe("every profile is made knowing when its account was made", () => {
  it("passes accountMadeAt at every buildDefaultProfile call", () => {
    const missing: string[] = [];
    for (const f of readdirSync(DIR).filter((n) => n.endsWith(".ts") && !n.endsWith(".test.ts"))) {
      const src = readFileSync(join(DIR, f), "utf8");
      const calls = src.split("buildDefaultProfile(").slice(1);
      calls.forEach((rest, i) => {
        const call = rest.slice(0, rest.indexOf(")", rest.indexOf("}") + 1) + 1);
        if (!/accountMadeAt/.test(call)) missing.push(`${f} call ${i + 1}`);
      });
    }
    expect(missing).toEqual([]);
  });
});
