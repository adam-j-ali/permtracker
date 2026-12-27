/**
 * A judge's or a court's newest fiscal year as a line to share and its picture, from the same counts the page prints:
 * the decisions, how they ended, the year and the date of EOIR's file. No name beyond the one EOIR prints.
 */
import { OUTCOMES, outcomeRows, RELIEF_OR_PROTECTION, type EoirOutcomes } from "@/lib/eoirCourts";
import { MIN_SHARE_DECISIONS } from "@/lib/eoirJudges";
import { formatInt, formatShare } from "@/lib/format";
import type { BarsSpec } from "@/lib/shareSpecs";

/** A bar takes the colour the page's own outcome bar gives it (bg-chart-red is "red"). */
const fillOf = (key: string) => OUTCOMES.find((o) => o.key === key)!.tone.replace("bg-chart-", "");

/** Null under the floor shares are given from. `subject` reads before "decided": "Immigration Judge Jane Roe". */
export function eoirShare({
  subject,
  title,
  fy,
  outcomes,
  asOf,
  address,
}: {
  subject: string;
  title: string;
  fy: string;
  outcomes: EoirOutcomes;
  /** The date of EOIR's file, as words. */
  asOf: string;
  address: string;
}): { line: string; picture: BarsSpec } | null {
  const rows = outcomeRows(outcomes);
  const decisions = rows.reduce((n, r) => n + r.n, 0);
  if (decisions < MIN_SHARE_DECISIONS) return null;
  const share = (n: number) => formatShare(n / decisions);
  const removed = rows.find((r) => r.key === "removal")!.n;
  const kept = rows.filter((r) => RELIEF_OR_PROTECTION.has(r.key)).reduce((n, r) => n + r.n, 0);
  return {
    line: `${subject}: ${formatInt(decisions)} decisions in removal cases in FY${fy}, ${share(removed)} ending in a removal order and ${share(kept)} in relief or protection. From EOIR's case file dated ${asOf}: ${address}`,
    picture: {
      kind: "bars",
      title,
      lead: { value: formatInt(decisions), rest: `decisions in removal cases, FY${fy}` },
      rows: rows.filter((r) => r.n > 0).map((r) => ({ label: r.label, value: r.n, text: share(r.n), fill: fillOf(r.key) })),
      note: `Justice Department, EOIR case data dated ${asOf}. How cases ended here, not how a new one will.`,
    },
  };
}
