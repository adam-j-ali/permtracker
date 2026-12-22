import { readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, it } from "vitest";

import { APPEAL_PREFIXES, daysPastBar } from "../lateCases";

const bar = { days: 336, n: 48_000, windowDays: 90 };
const c = { status: "ANALYST REVIEW", filed: "2026-01-20", isFinal: false };

it("says a case is past the bar only on DOL's first review, open, and the day after the bar", () => {
  expect(daysPastBar(c, bar, "2026-12-22")).toBeNull(); // 336 days: at the bar
  expect(daysPastBar(c, bar, "2026-12-23")).toBe(337);
  for (const status of ["RECONSIDERATION APPEALS", "BALCA APPEALS", "REQUEST FOR REVIEW", "NORD ISSUED", "DETERMINATION ISSUED", null]) {
    expect(daysPastBar({ ...c, status }, bar, "2027-06-01"), String(status)).toBeNull();
  }
  expect(daysPastBar({ ...c, isFinal: true }, bar, "2027-06-01")).toBeNull();
  expect(daysPastBar(c, null, "2027-06-01")).toBeNull();
});

it("leaves the same statuses out of the bar and out of the cases held to it", () => {
  const src = readFileSync(join(__dirname, "../../../scripts/build_entity_detail.py"), "utf8");
  const list = /LATE_LEAVES_OUT = \(([^)]*)\)/.exec(src)?.[1] ?? "";
  expect([...list.matchAll(/"([^"]+)"/g)].map((m) => m[1])).toEqual([...APPEAL_PREFIXES]);
});
