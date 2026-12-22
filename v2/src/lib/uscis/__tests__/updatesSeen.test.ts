import { expect, it } from "vitest";

import { updateLines } from "@convex/lib/uscisAccountUpdates";
import { clearSeen, keepSeen, newLines, readSeen } from "../updatesSeen";

it("marks what a second look adds, never on a first look, and forgets it all on signing out", () => {
  localStorage.clear();
  const first = updateLines({ updates: [{ on: "2026-12-01", code: "IAF" }] });
  expect(newLines(first, readSeen("case1:i485", localStorage)).size).toBe(0);
  keepSeen("case1:i485", first, localStorage);
  const second = updateLines({ updates: [{ on: "2026-12-01", code: "IAF" }, { on: "2026-12-09", code: "FJ" }] });
  expect([...newLines(second, readSeen("case1:i485", localStorage))]).toEqual(["2026-12-09|FJ|0"]);
  clearSeen(localStorage);
  expect(readSeen("case1:i485", localStorage)).toBeNull();
});

it("says what to do on the newest code alone, and nothing when that code names nothing", () => {
  const lines = updateLines({ updates: [{ on: "2026-12-01", code: "II" }, { on: "2026-12-09", code: "FJ" }] });
  expect(lines.map((l) => [l.code, Boolean(l.todo)])).toEqual([["FJ", true], ["II", false]]);
  expect(updateLines({ updates: [{ on: "2026-12-01", code: "FJ" }, { on: "2026-12-09", code: "FTA0" }] }).some((l) => l.todo)).toBe(false);
});
