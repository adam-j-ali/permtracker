import { describe, expect, it } from "vitest";

import { ReadTally, shapeOf } from "../readTally";

/** The hourly line of what the readers' time goes to (readTally.ts): statements added up, never a value in the log. */

const HOUR = 3_600_000;

describe("shapeOf", () => {
  it("names the same read once, however many values it lists", () => {
    const of = (n: number) => `SELECT a FROM t\n  WHERE b IN (${Array(n).fill("?").join(", ")})`;
    expect(shapeOf(of(2))).toBe("SELECT a FROM t WHERE b IN (?…)");
    expect(shapeOf(of(300))).toBe(shapeOf(of(2)));
    expect(shapeOf("WITH v(x, y) AS (VALUES (?, ?), (?, ?), (?, ?)) SELECT 1")).toBe("WITH v(x, y) AS (VALUES (?…)…) SELECT 1");
  });

  it("blanks a value written into the statement", () => {
    expect(shapeOf("SELECT 1 FROM t WHERE n = 'O''Hara Farms' AND k = 'x'")).toBe("SELECT 1 FROM t WHERE n = '…''…' AND k = '…'");
  });
});

describe("ReadTally", () => {
  it("adds an hour's reads up by statement, the one that held the readers longest first, then starts again", () => {
    const tally = new ReadTally("main", 0);
    expect(tally.add("SELECT quick", 2, 0, 1000)).toBeNull();
    expect(tally.add("SELECT slow", 1500, 400, 2000)).toBeNull();
    const line = tally.add("SELECT slow", 2500, 100, HOUR);
    expect(line).toEqual({
      file: "main",
      minutes: 60,
      reads: 3,
      heldS: 4,
      waitedS: 0.5,
      top: [
        { sql: "SELECT slow", n: 2, heldS: 4, worstS: 2.5, waitedS: 0.5 },
        { sql: "SELECT quick", n: 1, heldS: 0, worstS: 0, waitedS: 0 },
      ],
    });
    expect(tally.add("SELECT quick", 1, 0, 2 * HOUR)).toMatchObject({ reads: 1, top: [{ sql: "SELECT quick", n: 1 }] });
  });
});
