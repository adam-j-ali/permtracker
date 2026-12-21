import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

/** USCIS receipt alerts are a finished feature: no page, email, refusal or policy line calls them a beta. */
const files = execFileSync("git", ["ls-files", "src", "convex", "content"], { encoding: "utf8" })
  .split("\n")
  .filter((f) => /\.(ts|tsx|mdx)$/.test(f) && !/__tests__|\.test\.|_generated|content\/changelog|lib\/compare/.test(f));

describe("receipt alerts", () => {
  it("are never called a beta in words a reader sees", () => {
    const found = files.flatMap((f) =>
      readFileSync(f, "utf8")
        .split("\n")
        .map((line, i) => ({ at: `${f}:${i + 1}`, line: line.replace(/\/\/.*$/, "") }))
        .filter(({ line }) => !/^\s*(\*|\/\*)/.test(line) && /\bbeta\b/i.test(line) && /alert|receipt|watch/i.test(line) && !/(identifier|"beta"|'beta'|beta_|\bbeta:)/.test(line)),
    );
    expect(found.map((x) => `${x.at} ${x.line.trim().slice(0, 90)}`)).toEqual([]);
  });
});
