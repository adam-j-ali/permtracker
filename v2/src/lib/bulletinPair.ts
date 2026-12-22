/**
 * Every bulletin's final-action cells for the lines a page shows, packed for the browser: one string a month, the
 * cells in category then country order, so a reader can compare any two months without another read.
 */

import type { BulletinMonth, CountryKey } from "@/lib/perm";

export interface PackedBulletins {
  categories: string[];
  countries: CountryKey[];
  /** [bulletin month, its cells], oldest first. */
  months: [string, string][];
}

export function packBulletins(months: readonly BulletinMonth[], categories: readonly string[], countries: readonly CountryKey[]): PackedBulletins {
  return {
    categories: [...categories],
    countries: [...countries],
    months: months.map((m) => [m.bulletinMonth, categories.flatMap((c) => countries.map((k) => m.finalAction[c]?.[k] ?? "")).join(",")]),
  };
}

/** The asked months back in the shape `bulletinMoves` reads; a month not held is left out. */
export function unpackBulletins(p: PackedBulletins, asked: readonly string[]): BulletinMonth[] {
  return asked.flatMap((month) => {
    const found = p.months.find(([m]) => m === month);
    if (!found) return [];
    const cells = found[1].split(",");
    const finalAction = Object.fromEntries(
      p.categories.map((category, i) => [
        category,
        Object.fromEntries(p.countries.flatMap((k, j) => (cells[i * p.countries.length + j] ? [[k, cells[i * p.countries.length + j]!]] : []))),
      ]),
    );
    return [{ bulletinMonth: month, finalAction, datesForFiling: {} } as BulletinMonth];
  });
}
