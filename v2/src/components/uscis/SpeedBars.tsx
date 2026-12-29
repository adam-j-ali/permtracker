import { RangeBars } from "@/components/uscis/RangeBars";
import { formatInt } from "@/lib/format";
import type { LineSpeed } from "@/lib/n400Line";
import { PAST_REACH } from "@/lib/n400Words";
import { monthYear } from "@convex/lib/months";

/** "December 2024 to November 2025": the months a speed was counted over. */
export const speedMonths = (s: Pick<LineSpeed, "from" | "to">): string => `${monthYear(s.from) ?? s.from} to ${monthYear(s.to) ?? s.to}`;

/** What a speed is, in the reader's words. */
export const SPEED_NAMES: Record<LineSpeed["key"], string> = {
  before: "As fast as the year before",
  year: "As fast as the last 12 months",
  now: "As fast as USCIS's newest quarter",
};

/**
 * When people who filed on one day are decided, a bar a speed: it starts where a quarter of those still waiting are
 * decided and ends where four in five are, with a mark where half are.
 */
export function SpeedBars({ speeds, from, label }: { speeds: readonly LineSpeed[]; from: string; label: string }) {
  const rows = speeds.map((s) => {
    const half = s.half ? monthYear(s.half) : null;
    return {
      key: s.key,
      name: SPEED_NAMES[s.key],
      value: half ?? PAST_REACH,
      from: s.quarter,
      to: s.most,
      mark: s.half,
      note: `${formatInt(Math.round(s.perMonth))} decided a month, ${speedMonths(s)}`,
      tip: `${SPEED_NAMES[s.key]}\n${half ? `Half of those still waiting by ${half}` : PAST_REACH}${s.quarter && s.most ? `\nA quarter by ${monthYear(s.quarter)}, four in five by ${monthYear(s.most)}` : ""}\n${formatInt(Math.round(s.perMonth))} decided a month, ${speedMonths(s)}`,
    };
  });
  return <RangeBars rows={rows} start={from} label={label} />;
}
