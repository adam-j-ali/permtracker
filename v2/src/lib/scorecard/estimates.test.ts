import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { ESTIMATORS, UNGRADED } from "./estimates";

const DECLARED = /export (?:async )?(?:function|const) ((?:estimate|predict|project|forecast)[A-Z]\w*)/g;

function declared(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((f) => /\.tsx?$/.test(f) && !f.includes("__tests__") && !f.includes(".test."))
    .flatMap((f) => [...readFileSync(join(dir, f), "utf8").matchAll(DECLARED)].map((m) => m[1]!));
}

const found = new Set([...declared("src/lib"), ...declared("convex/lib")]);

describe("every estimate the site shows is graded or named as ungraded", () => {
  it("lists every function that dates or predicts something", () => {
    expect([...found].filter((f) => !(f in ESTIMATORS))).toEqual([]);
  });

  it("lists no function that's gone", () => {
    expect(Object.keys(ESTIMATORS).filter((f) => !found.has(f))).toEqual([]);
  });

  it("gives every ungraded entry its own address", () => {
    const hrefs = Object.values(UNGRADED).map((u) => u.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });
});
