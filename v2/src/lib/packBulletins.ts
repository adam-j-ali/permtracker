import type { BulletinMonth, CountryKey } from "@/lib/perm";

/**
 * The visa bulletin archive for a client part's props, which travel in the page's data: every month's cutoffs as one
 * run-length string a line. A cutoff holds for months at a time, and written out the archive was a third of a
 * megabyte.
 */
export interface PackedBulletins {
  months: string[];
  /** One string a line, keyed "chart|category|country": the cells in month order, "01JAN13*3,C" for a repeat. */
  lines: Record<string, string>;
}

const CHARTS = ["finalAction", "datesForFiling"] as const;

export function packBulletins(bulletins: readonly BulletinMonth[]): PackedBulletins {
  const cells = new Map<string, string[]>();
  bulletins.forEach((b, i) => {
    for (const chart of CHARTS) {
      for (const [category, byCountry] of Object.entries(b[chart])) {
        for (const [country, cell] of Object.entries(byCountry)) {
          const key = `${chart}|${category}|${country}`;
          let line = cells.get(key);
          if (!line) cells.set(key, (line = Array<string>(bulletins.length).fill("")));
          line[i] = cell;
        }
      }
    }
  });
  const runs = (line: string[]) => {
    const out: string[] = [];
    for (let i = 0; i < line.length; ) {
      let n = 1;
      while (line[i + n] === line[i]) n += 1;
      out.push(n > 1 ? `${line[i]}*${n}` : line[i]!);
      i += n;
    }
    return out.join(",");
  };
  return { months: bulletins.map((b) => b.bulletinMonth), lines: Object.fromEntries([...cells].map(([k, v]) => [k, runs(v)])) };
}

export function unpackBulletins({ months, lines }: PackedBulletins): BulletinMonth[] {
  const out: BulletinMonth[] = months.map((bulletinMonth) => ({ bulletinMonth, finalAction: {}, datesForFiling: {} }));
  for (const [key, packed] of Object.entries(lines)) {
    const [chart, category, country] = key.split("|") as [(typeof CHARTS)[number], string, CountryKey];
    let i = 0;
    for (const run of packed.split(",")) {
      const [cell, times] = run.split("*") as [string, string?];
      for (let n = Number(times ?? 1); n > 0; n--, i++) {
        if (cell) (out[i]![chart][category] ??= {})[country] = cell;
      }
    }
  }
  return out;
}
