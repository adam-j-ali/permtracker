import type { FilingMonth } from "@/lib/byTheNumbers";

/** The months as page data: each name once, each month's list as [name index, cases] run together. */
export interface PackedFilingMonths {
  titles: string[];
  employers: [slug: string, name: string][];
  months: [month: string, filed: number, newEmployers: number, titles: number[], employers: number[]][];
}

export function packFilingMonths(months: readonly FilingMonth[]): PackedFilingMonths {
  const titles = new Map<string, number>();
  const employers = new Map<string, number>();
  const names: [string, string][] = [];
  const index = (map: Map<string, number>, key: string, add?: () => void) => {
    let i = map.get(key);
    if (i === undefined) {
      i = map.size;
      map.set(key, i);
      add?.();
    }
    return i;
  };
  const packed = months.map((m): PackedFilingMonths["months"][number] => [
    m.month,
    m.filed,
    m.newEmployers,
    m.titles.flatMap(([title, n]) => [index(titles, title), n]),
    m.employers.flatMap(([slug, name, n]) => [index(employers, `${slug}\n${name}`, () => names.push([slug, name])), n]),
  ]);
  return { titles: [...titles.keys()], employers: names, months: packed };
}

export function unpackFilingMonths(p: PackedFilingMonths): FilingMonth[] {
  const pairs = (flat: number[]) => Array.from({ length: flat.length / 2 }, (_, i) => [flat[i * 2]!, flat[i * 2 + 1]!] as const);
  return p.months.map(([month, filed, newEmployers, t, e]) => ({
    month,
    filed,
    newEmployers,
    titles: pairs(t).map(([i, n]) => [p.titles[i]!, n]),
    employers: pairs(e).map(([i, n]) => [...p.employers[i]!, n]),
  }));
}
