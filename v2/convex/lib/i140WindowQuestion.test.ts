import { describe, expect, it } from "vitest";
import { questionFor } from "./questions";

const NOW = new Date("2026-12-23T15:00:00Z");
const ask = (line: string) => questionFor(line, NOW);

describe("the I-140's last day from a certification day", () => {
  // The dates DOL prints, as the guide's own table has them: certification + 179.
  it.each([
    ["PERM certified October 5, 2026, when is the I-140 deadline", "April 2, 2027"],
    ["when must the I-140 be filed? perm was certified on 7/15/2026", "January 10, 2027"],
    ["i-140 last day, certification date: 2026-10-05", "April 2, 2027"],
    ["perm approved 5 oct 2026 by when do we file i140", "April 2, 2027"],
    ["perm certified oct 5 when does it expire", "April 2, 2027"],
  ])("%s", (line, last) => {
    const q = ask(line);
    expect(q?.id).toBe("i140-deadline");
    expect(q?.says?.short).toContain(`by ${last}`);
    expect(q?.says?.full).toContain("go by the printed one");
  });

  it("names the paper filing's extra day only when the last day isn't a business day", () => {
    // Dec 1 2026 + 179 is Saturday, May 29 2027; Oct 5 2026 + 179 is a Friday.
    expect(ask("perm certified dec 1 2026 i-140 deadline")?.says?.full).toMatch(/Saturday, May 29, 2027.*gives an online one no extra day/);
    expect(ask("perm certified oct 5 2026 i-140 deadline")?.says?.full).not.toContain("business day");
  });

  it("says a last day behind today has passed, and never tells anyone to file by it", () => {
    // Certified June 26 2026 + 179 is December 22; June 27 + 179 is December 23, today, which still counts.
    const late = ask("perm certified june 26 2026 i-140 deadline")?.says;
    expect(late?.short).toMatch(/^That day has passed\..*due by December 22, 2026/);
    expect(late?.full).toMatch(/^That day has passed\..*due by Tuesday, December 22, 2026/);
    expect(`${late?.short} ${late?.full}`).not.toMatch(/File the I-140 by|After that the certification expires/);
    expect(ask("perm certified june 27 2026 i-140 deadline")?.says?.short).toMatch(/^File the I-140 by December 23, 2026/);
  });

  it.each([
    "how many days after perm approval to file the i-140",
    "perm certified oct 5 or oct 6, i-140 deadline", // two days
    "perm filed oct 5 2025, now certified, i-140 deadline", // the filing's day
    "perm certified, i-140 deadline, priority date dec 1 2025", // the priority date
    "perm certified jan 15 2027 i-140 deadline", // still to come
    "perm certified feb 30 2026 i-140 deadline",
    "perm certified 5 days ago, i-140 deadline",
  ])("works out no date: %s", (line) => {
    expect(ask(line)?.says).toBeUndefined();
    expect(ask(line)?.id).toBe("i140-deadline");
  });

  it("never counts a premium clock from the day a PERM was certified", () => {
    expect(ask("perm certified dec 1, i-140 premium deadline")?.says).toBeUndefined();
  });
});
