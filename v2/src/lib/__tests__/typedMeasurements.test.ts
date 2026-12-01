/**
 * No typed measurement outlives its recheck day, each register entry still names a real constant, and no constant that
 * reads like a measurement goes unregistered: a new one is registered with its source and recheck day, or listed in
 * NOT_MEASUREMENTS with the reason it isn't one.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { NOT_MEASUREMENTS, TYPED_MEASUREMENTS } from "../typedMeasurements";

const ROOT = join(__dirname, "../../..");
const todayEastern = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());

/** Where typed figures live: the libraries, the components and Convex's libraries. */
const SWEPT = ["src/lib", "src/components", "convex/lib"];

const CONST = /^\s*(?:export\s+)?const\s+([A-Z][A-Z0-9_]*)\s*(?::[^=]+?)?\s*=\s*(.*)$/;
/** A comment that says the figure came from data. */
const SAYS_MEASURED =
  /\bmeasur(?:ed|ement|ements)\b|\bbacktest|\bcalibrat|\bderived from\b|\bmedian\b|\bpercentiles?\b|\bobserved\b|\bover [0-9][0-9,]{2,} /i;
/** A name that says it's a share, a rate or a typical value. */
const NAMED_MEASURE = /(?:^|_)(?:SHARE|RATE|RATIO|FRACTION|PCT|PERCENT|MEDIAN|TYPICAL|PACE)(?:_|$)/;

const isComment = (line: string) => {
  const t = line.trim();
  return t.startsWith("*") || t.startsWith("/**") || t.startsWith("//") || t.startsWith("/*") || t.endsWith("*/");
};

/** A number, a sum of numbers, or a table of them with no words in its values. */
function isNumeric(value: string, rest: readonly string[]): boolean {
  const v = value.trim();
  if (/^[-(]?\s*-?\d/.test(v)) return true;
  if (!v.startsWith("[") && !v.startsWith("{")) return false;
  let block = v;
  const depthOf = (s: string) => (s.match(/[[{]/g) ?? []).length - (s.match(/[\]}]/g) ?? []).length;
  let depth = depthOf(v);
  for (let k = 0; depth > 0 && k < rest.length && k < 60; k++) {
    block += `\n${rest[k]}`;
    depth += depthOf(rest[k]!);
  }
  const values = block.replace(/(["'])[^"'\n]*\1\s*:/g, ":");
  return !/["'`<]/.test(values) && /\d/.test(values);
}

interface MeasuredLooking {
  file: string;
  name: string;
  line: number;
}

/** Every named numeric constant in a source whose comment or name says it was measured. */
function measuredLooking(file: string, source: string): MeasuredLooking[] {
  const lines = source.split("\n");
  const out: MeasuredLooking[] = [];
  for (let i = 0; i < lines.length; i++) {
    const m = CONST.exec(lines[i]!);
    if (!m || !isNumeric(m[2]!, lines.slice(i + 1))) continue;
    // Its own comment, or, for a bare constant right under others, the comment over that group.
    let j = i - 1;
    while (j >= 0 && CONST.test(lines[j]!)) j--;
    const comment: string[] = [];
    for (; j >= 0 && isComment(lines[j]!); j--) comment.unshift(lines[j]!);
    const text = `${comment.join(" ")} ${lines[i]}`;
    if (SAYS_MEASURED.test(text) || NAMED_MEASURE.test(m[1]!)) out.push({ file, name: m[1]!, line: i + 1 });
  }
  return out;
}

function files(dir: string): string[] {
  return readdirSync(join(ROOT, dir)).flatMap((name) => {
    const rel = `${dir}/${name}`;
    if (statSync(join(ROOT, rel)).isDirectory()) return name === "__tests__" || name === "_generated" ? [] : files(rel);
    return /\.tsx?$/.test(name) && !/\.(test|stories)\.tsx?$/.test(name) ? [rel] : [];
  });
}

const key = (x: { file: string; name: string }) => `${x.file}:${x.name}`;
const defines = (file: string, name: string) =>
  new RegExp(`^\\s*(?:export\\s+)?const\\s+${name}\\b`, "m").test(readFileSync(join(ROOT, file), "utf8"));

describe("TYPED_MEASUREMENTS", () => {
  it.each(TYPED_MEASUREMENTS.map((m) => [m.name, m] as const))("%s is still defined where the register says", (_n, m) => {
    expect(defines(m.file, m.name)).toBe(true);
  });

  it("has none past its recheck day", () => {
    const due = TYPED_MEASUREMENTS.filter((m) => m.recheckBy < todayEastern).map((m) => `${m.name}: ${m.next} (due ${m.recheckBy})`);
    expect(due).toEqual([]);
  });

  it("writes each recheck day as a real day", () => {
    for (const m of TYPED_MEASUREMENTS) expect(Number.isNaN(Date.parse(`${m.recheckBy}T12:00:00Z`))).toBe(false);
  });
});

describe("a constant that reads like a measurement is registered or says why it isn't one", () => {
  it("finds a measured constant by its comment or its name, a group sharing one comment, and passes the rest", () => {
    const planted = [
      "/** Median share of DOL's daily output the front cohort absorbs. */",
      "export const FRONT_ABSORBS = 0.62;",
      "/** MEASURED over ten seasons. */",
      "export const LATE_DAY = 0.43;",
      "export const EARLY_DAY = 0.67;",
      "const OFFER_SHARE = 0.4;",
      "/** The table's figures, measured Nov 1. */",
      "export const STEPS = [13, 14, 15] as const;",
      "/** Rows a page shows. */",
      "export const PAGE_SIZE = 25;",
      "/** Words, not figures, measured for length. */",
      'export const WORDS = { a: "it\'s 3 words", b: "two" };',
    ].join("\n");
    expect(measuredLooking("x.ts", planted).map((x) => x.name)).toEqual(["FRONT_ABSORBS", "LATE_DAY", "EARLY_DAY", "OFFER_SHARE", "STEPS"]);
  });

  const found = SWEPT.flatMap(files).flatMap((f) => measuredLooking(f, readFileSync(join(ROOT, f), "utf8")));

  it("sweeps the libraries, the components and Convex's libraries", () => {
    expect(found.length).toBeGreaterThan(50);
  });

  it("has every one registered or listed with its reason", () => {
    const known = new Set([...TYPED_MEASUREMENTS, ...NOT_MEASUREMENTS].map(key));
    const loose = found.filter((x) => !known.has(key(x))).map((x) => `${x.file}:${x.line} ${x.name}`);
    expect(loose, "register each in TYPED_MEASUREMENTS (source, recheck day) or list it in NOT_MEASUREMENTS (why)").toEqual([]);
  });

  it("lists nothing twice, nothing both ways, and nothing that has left its file", () => {
    const keys = [...TYPED_MEASUREMENTS, ...NOT_MEASUREMENTS].map(key);
    expect(keys.filter((k, i) => keys.indexOf(k) !== i)).toEqual([]);
    const gone = NOT_MEASUREMENTS.filter((x) => !defines(x.file, x.name)).map(key);
    expect(gone).toEqual([]);
  });

  it("gives every listed one a reason", () => {
    for (const x of NOT_MEASUREMENTS) expect(x.why.length, key(x)).toBeGreaterThan(20);
  });
});
