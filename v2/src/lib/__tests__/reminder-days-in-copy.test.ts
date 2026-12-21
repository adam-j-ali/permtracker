import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

import { DEFAULT_REMINDER_DAYS, reminderDaysInWords } from "@convex/lib/userDefaults";

/**
 * Copy that tells people when the app reminds them says the default the app gives a new account: a month, a week
 * and a day before (perm_flow.md, Notifications; DEFAULT_REMINDER_DAYS). The five days every account had before
 * Dec 1 2026 were typed into four pages and a guide by hand; these phrasings of them are out of every page now.
 */

const ROOTS = ["src", "content", "convex/lib/rag"];
const OLD_DEFAULT = [/30, 14, 7, 3 and 1 day/, /1, 3, 7, 14,? (?:and )?30 days/, /30, 14, 7, 1 day sequence/];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "__tests__" || name === "node_modules" ? [] : files(path);
    return /\.(tsx?|mdx)$/.test(name) && !/\.test\./.test(name) ? [path] : [];
  });
}

describe("reminder days in copy", () => {
  it("says the default in words, furthest first", () => {
    expect(reminderDaysInWords()).toBe("30, 7 and 1 day");
    expect([...DEFAULT_REMINDER_DAYS].sort((a, b) => a - b)).toEqual([1, 7, 30]);
    expect(reminderDaysInWords([7, 14])).toBe("14 and 7 days");
    expect(reminderDaysInWords([3])).toBe("3 days");
  });

  it("no page, guide or chat knowledge states the old five-day default", () => {
    const offenders: string[] = [];
    for (const file of ROOTS.flatMap(files)) {
      const text = readFileSync(file, "utf8");
      for (const pattern of OLD_DEFAULT) {
        // A screenshot's alt text describes the picture as it was taken, so an <img> alt may still name its days.
        const lines = text.split("\n").filter((line) => pattern.test(line) && !/\balt[=:]/.test(line));
        if (lines.length) offenders.push(`${file}: ${lines[0]!.trim().slice(0, 120)}`);
      }
    }
    expect(offenders).toEqual([]);
    // It reads every page, guide and chat file: seconds on a busy machine, past vitest's 5-second default.
  }, 30_000);
});
