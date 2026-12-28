import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

/** USCIS receipt alerts are a finished feature: no page, email, refusal or policy line calls anything here a beta.
 *  A pattern's own `\b` before "eta" (ETA 9089) isn't the word. */
const files = execFileSync("git", ["ls-files", "src", "convex", "content"], { encoding: "utf8" })
  .split("\n")
  .filter((f) => /\.(ts|tsx|mdx)$/.test(f) && !/__tests__|\.test\.|_generated|content\/changelog|lib\/compare/.test(f));

describe("our features", () => {
  it("are never called a beta in words a reader sees", () => {
    const found = files.flatMap((f) =>
      readFileSync(f, "utf8")
        .split("\n")
        .map((line, i) => ({ at: `${f}:${i + 1}`, line: line.replace(/\/\/.*$/, "") }))
        .filter(({ line }) => !/^\s*(\*|\/\*)/.test(line) && /\bbeta\b/i.test(line) && !/\\beta/i.test(line)),
    );
    expect(found.map((x) => `${x.at} ${x.line.trim().slice(0, 90)}`)).toEqual([]);
  });
});
