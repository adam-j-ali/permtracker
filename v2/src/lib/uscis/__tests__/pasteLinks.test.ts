import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// What's pasted stays in the browser. A link drawn from it that loads ahead would ask our server for that form's or that
// office's page before anybody taps, so every link in these parts waits for the tap.
const DRAWN_FROM_A_PASTE = [
  "src/components/tools/UscisAccountReader.tsx",
  "src/components/uscis/AccountFindings.tsx",
  "src/components/uscis/AccountAnswers.tsx",
  "src/components/cases/AccountPasteDialog.tsx",
];

describe("links drawn from a pasted case", () => {
  it.each(DRAWN_FROM_A_PASTE)("never load ahead of a tap: %s", (file) => {
    const source = readFileSync(file, "utf8");
    const links = source.match(/<Link\b[^>]*>/g) ?? [];
    expect(links.filter((l) => !l.includes("prefetch={false}"))).toEqual([]);
    // The hover and touch link loads ahead by design.
    expect(source).not.toContain("IntentLink");
  });
});
