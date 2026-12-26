/**
 * A monthly wait trend as numbers alone, for the client part that draws it (WaitTrendWindows). Drawn by a server part,
 * its 144 columns and their hidden tables travelled twice, in the HTML and again in the page's data; packed, the page's
 * data holds each month once. `unpack(pack(series))` is the series.
 */
import type { SeriesMonth } from "@/lib/pwdNow";

export interface PackedTrend {
  /** The first month, "2014-10"; every later one follows it. */
  first: string;
  /** Four numbers a month in order (cases, 25th, 50th and 75th percentile days); 0 alone is a month with no reading. */
  v: number[];
  /** Which months, by place, came from our own check rather than DOL's files. */
  sweep: number[];
  /** Which months, by place, are still under way. */
  partial: number[];
}

export function packTrend(series: readonly SeriesMonth[]): PackedTrend {
  const out: PackedTrend = { first: series[0]?.m ?? "", v: [], sweep: [], partial: [] };
  series.forEach((m, i) => {
    if (m.gap) {
      out.v.push(0);
      return;
    }
    out.v.push(m.n, m.p25, m.p50, m.p75);
    if (m.from === "sweep") out.sweep.push(i);
    if (m.partial) out.partial.push(i);
  });
  return out;
}

export function unpackTrend(p: PackedTrend): SeriesMonth[] {
  const out: SeriesMonth[] = [];
  const sweep = new Set(p.sweep);
  const partial = new Set(p.partial);
  let [y, mo] = p.first.split("-").map(Number) as [number, number];
  for (let at = 0; at < p.v.length; ) {
    const m = `${y}-${String(mo).padStart(2, "0")}`;
    const i = out.length;
    // A measured month always counts at least one case, so a 0 in the first place is a month with no reading.
    if (p.v[at] === 0) {
      out.push({ m, gap: true });
      at += 1;
    } else {
      const [n, p25, p50, p75] = p.v.slice(at, at + 4) as [number, number, number, number];
      out.push({ m, n, p25, p50, p75, from: sweep.has(i) ? "sweep" : "files", ...(partial.has(i) ? { partial: true } : {}) });
      at += 4;
    }
    mo += 1;
    if (mo > 12) {
      mo = 1;
      y += 1;
    }
  }
  return out;
}
