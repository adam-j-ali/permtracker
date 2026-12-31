import type { PayBar } from "@/components/data/PayBars";
import type { MarketPay } from "@/lib/db/reference";
import { formatDollars } from "@/lib/format";

/** One job or area of the market-pay figure: BLS's spread and DOL's levels there. */
export interface PayRow {
  key: string;
  label: string;
  /** Said after the name on the bar. */
  note?: string;
  pay: MarketPay | null;
  /** Yearly, Level I to IV, or null where DOL publishes none for this area. */
  levels: (number | null)[] | null;
  href?: string | null;
}

const LEVEL_NAMES = ["I", "II", "III", "IV"] as const;

/** A row's hover detail: every figure BLS and DOL publish for it. */
function payTip(row: PayRow): string {
  const lines = [row.label];
  const add = (name: string, value: number | null | undefined) => value != null && lines.push(`${name}: ${formatDollars(value)}`);
  add("1 in 10 earn less", row.pay?.p10);
  add("1 in 4 earn less", row.pay?.p25);
  add("Typical", row.pay?.median);
  add("1 in 4 earn more", row.pay?.p75);
  add("1 in 10 earn more", row.pay?.p90);
  (row.levels ?? []).forEach((v, i) => add(`DOL Level ${LEVEL_NAMES[i]}`, v));
  return lines.join("\n");
}

/** One bar for each row BLS publishes a median for; the rest stay in the table beside them. */
export function payBars(rows: readonly PayRow[]): PayBar[] {
  return rows.flatMap((row) =>
    row.pay?.median == null ? [] : [{ key: row.key, label: row.label, note: row.note, pay: row.pay.median, tip: payTip(row), href: row.href }],
  );
}
