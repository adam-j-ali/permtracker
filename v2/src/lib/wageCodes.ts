import { SOC_CODE_RE, socGroup } from "@/lib/socCode";

/**
 * What DOL set for each job code employers suggested on a PERM wage request (perm_docs['wage_codes_set'], written by
 * scripts/lib_wage_codes.py with the wage-request file's own load): the shapes, and which record a typed code reads.
 */

export interface CodeSet {
  soc: string;
  title: string;
  n: number;
  /** How much more its wage is than the first one's, in percent; absent when too few requests can be compared. */
  pay?: number;
}

export interface CodeRecord {
  title: string;
  n: number;
  kept: number;
  set: CodeSet[];
  other: number;
  /** One employer filed more than half of these requests. */
  oneEmployer?: boolean;
}

export interface WageCodesDoc {
  file: string;
  fiscalYear: number;
  through: string | null;
  floor: number;
  requests: number;
  kept: number;
  codes: Record<string, CodeRecord>;
  under: Record<string, number>;
}

export type WageCodesAnswer = {
  file: string;
  fiscalYear: number;
  floor: number;
} & (
  | { kind: "records"; records: (CodeRecord & { code: string; retired: boolean })[] }
  /** Suggested, on too few requests to show; `n` is 0 for a code no request suggested. */
  | { kind: "few"; code: string; n: number }
);

/**
 * A code with its O*NET ending (15-1299.09) reads its own record; the six-digit form reads every ending's, the one with
 * the most requests first. `replaced` says whether the 2018 list moved jobs out of a number. Some of those
 * numbers are still in use (13-2051), so one is retired only when DOL also set it on none of its requests. Null for
 * text that isn't a code.
 */
export function answerFor(doc: WageCodesDoc, typed: string, replaced: (group: string) => boolean): WageCodesAnswer | null {
  const code = typed.trim();
  const group = SOC_CODE_RE.test(code) ? socGroup(code) : null;
  if (!group) return null;
  const from = { file: doc.file, fiscalYear: doc.fiscalYear, floor: doc.floor };
  const asked = (c: string) => (code === group ? socGroup(c) === group : c === code);
  const records = Object.entries(doc.codes)
    .filter(([c]) => asked(c))
    .sort((a, b) => b[1].n - a[1].n)
    .map(([c, r]) => ({ ...r, code: c, retired: r.kept === 0 && replaced(group) }));
  if (records.length) return { ...from, kind: "records", records };
  const [most] = Object.entries(doc.under).filter(([c]) => asked(c)).sort((a, b) => b[1] - a[1]);
  return { ...from, kind: "few", code: most?.[0] ?? code, n: most?.[1] ?? 0 };
}

/** "fiscal year 2026 through the fourth quarter", from DOL's own file name; the year alone when it names no quarter. */
export function filePeriod(file: string, fiscalYear: number): string {
  const quarter = /_Q([1-4])\b/.exec(file)?.[1];
  const words = quarter ? ["first", "second", "third", "fourth"][Number(quarter) - 1] : null;
  return `fiscal year ${fiscalYear}${words ? ` through the ${words} quarter` : ""}`;
}
