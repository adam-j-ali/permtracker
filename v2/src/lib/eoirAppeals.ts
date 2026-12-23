/**
 * Appeals to the Board of Immigration Appeals: perm_docs['eoir_appeals'], written by scripts/ingest_eoir_appeals.py
 * from EOIR's monthly case file (its docstring defines every figure). Totals only: no person or case is in the
 * document. Pure, so the page and its tests share it.
 *
 * The median of the decided appeals leaves out the ones still waiting, which are most of those filed lately, so the
 * page answers with `within`: the share decided inside a year, the waiting ones counted as waiting.
 */
import { formatInt, formatShareOf, formatWholeShare } from "@/lib/format";
import { MONTH_NAMES } from "@convex/lib/months";

export const APPEALS_PATH = "/immigration-appeals";

export type AppealKind =
  | "removal"
  | "bond"
  | "judge_motion"
  | "board_motion"
  | "visa_petition"
  | "interlocutory"
  | "circuit_remand"
  | "other";

export type AppealOutcome = "dismissed" | "summary" | "remanded" | "returned" | "sustained" | "denied" | "withdrawn" | "ended" | "other";

export interface AppealGroup {
  waiting: number;
  /** Appeals filed in the last 12 months, the ones `within` follows. */
  filed_12m: number;
  /** Share decided within that many days, 0 to 1; null where too few appeals were followed that long. */
  within: { "90": number | null; "180": number | null; "365": number | null };
  /** Appeals filed in the 12 months before those, each followed a whole year. */
  year_before: { filed: number; within_year: number } | null;
  /** Days taken by the appeals decided in the fiscal year: the decided ones only. */
  decided_days: { n: number; p25: number; median: number; p75: number } | null;
  filed_fy: number;
  decided_fy: number;
  outcomes: Partial<Record<AppealOutcome, number>>;
}

export interface QuarterCount {
  filed: number;
  decided: number;
}

export interface AppealQuarter extends QuarterCount {
  /** "2025-Q1", a calendar quarter. */
  quarter: string;
  detained: QuarterCount;
  not_detained: QuarterCount;
}

export interface EoirAppealsDoc {
  as_of: string;
  fy: number;
  source: { page: string };
  waiting: number;
  kinds: Partial<Record<AppealKind, AppealGroup>>;
  removal: {
    custody: Partial<Record<"detained" | "not_detained", AppealGroup>>;
    by: Partial<Record<"person" | "government", AppealGroup>>;
    quarters: AppealQuarter[];
    waiting_since: { fy: number; n: number }[];
  };
  bond_by: Partial<Record<"person" | "government", AppealGroup>>;
  series: { fy: number; filed: number; decided: number; removal_filed: number; removal_decided: number }[];
  checks: { source: string; url: string; years: { fy: number; pending: { ours: number; eoir: number } }[] };
}

/** Each kind of appeal in plain words, and the part of the page about it. */
export const APPEAL_KINDS: readonly { key: AppealKind; label: string; href?: string }[] = [
  { key: "removal", label: "A judge's decision in a removal case", href: "#outcomes" },
  { key: "judge_motion", label: "A judge's answer to a motion to reopen", href: "#motions" },
  { key: "board_motion", label: "A motion asking the Board to look again", href: "#motions" },
  { key: "bond", label: "A bond decision", href: "#bond" },
  { key: "circuit_remand", label: "Sent back by a federal appeals court" },
  { key: "visa_petition", label: "A denied family visa petition", href: "#visa-petitions" },
  { key: "interlocutory", label: "A ruling made before the judge's final decision" },
  { key: "other", label: "Everything else" },
];

/** How an appeal ends. Red for one turned down and green for one granted, as everywhere on the site. */
const OUTCOMES: readonly { key: AppealOutcome; tone: string; label: string }[] = [
  { key: "dismissed", tone: "bg-chart-red", label: "The judge's decision stands" },
  { key: "summary", tone: "bg-chart-orange", label: "Dismissed without a full review" },
  { key: "denied", tone: "bg-chart-red", label: "Motion denied" },
  { key: "remanded", tone: "bg-chart-blue", label: "Sent back to the judge" },
  { key: "returned", tone: "bg-chart-sage", label: "Sent back to complete the record" },
  { key: "sustained", tone: "bg-chart-green", label: "Granted by the Board itself" },
  { key: "withdrawn", tone: "bg-chart-purple", label: "Withdrawn" },
  { key: "other", tone: "bg-chart-yellow", label: "Case closed, or another result" },
];

/** The list of appeals in the master search (src/lib/search/recordSets.ts), and each outcome in its words, whatever was appealed. */
export const APPEALS_SET = "immigration-appeals";
export const APPEAL_OUTCOME_WORDS: Record<AppealOutcome | "waiting", string> = {
  waiting: "Still waiting",
  dismissed: "Dismissed, so the earlier decision stands",
  summary: "Dismissed without a full review",
  denied: "Motion denied",
  remanded: "Sent back for a new decision",
  returned: "Sent back to complete the record",
  sustained: "Granted by the Board itself",
  withdrawn: "Withdrawn",
  ended: "Case closed or ended",
  other: "Another result",
};
export const APPEAL_FILERS = { person: "The person", government: "The government", petitioner: "The visa petitioner", other: "Not recorded" };
export const APPEAL_CUSTODY = { detained: "Detained", not_detained: "Not detained", unknown: "Not recorded" };

/** A visa petition is USCIS's decision, so nothing in it was a judge's. */
const PETITION_LABELS: Partial<Record<AppealOutcome, string>> = {
  dismissed: "USCIS's denial stands",
  remanded: "Sent back to USCIS",
};

export function appealOutcomes(group: AppealGroup, kind: "court" | "petition" = "court") {
  // A case closed joins the rest, and so does a motion denied inside a petition's appeals (a handful).
  const rest: AppealOutcome[] = kind === "petition" ? ["ended", "denied", "other"] : ["ended", "other"];
  return OUTCOMES.flatMap((o) => {
    if (o.key !== "other" && rest.includes(o.key)) return [];
    const keys = o.key === "other" ? rest : [o.key];
    const value = keys.reduce((a, k) => a + (group.outcomes[k] ?? 0), 0);
    return value > 0 ? [{ key: o.key, keys, tone: o.tone, label: (kind === "petition" && PETITION_LABELS[o.key]) || o.label, value }] : [];
  });
}

/** One outcome's share of the group's decided appeals, in words; null where nothing was decided. */
export function outcomeShare(group: AppealGroup | undefined, ...keys: AppealOutcome[]): string | null {
  if (!group) return null;
  const total = Object.values(group.outcomes).reduce((a, n) => a + n, 0);
  return total > 0 ? formatShareOf(keys.reduce((a, k) => a + (group.outcomes[k] ?? 0), 0), total) : null;
}

/** The page's first sentence: the share decided within a year, never the decided ones' median. */
export function appealAnswer(doc: EoirAppealsDoc): string {
  const free = doc.removal.custody.not_detained?.within["365"] ?? null;
  const held = doc.removal.custody.detained?.within["365"] ?? null;
  if (free === null || held === null) return `${formatInt(doc.waiting)} appeals are waiting at the Board of Immigration Appeals.`;
  return `Within a year, the Board of Immigration Appeals decides about ${formatWholeShare(free)} of appeals when the person isn't detained, and ${formatWholeShare(held)} when the person is.`;
}

/** "2025-Q1" as "January to March 2025". */
export function quarterMonths(quarter: string): string {
  const [year, q] = quarter.split("-Q");
  const first = (Number(q) - 1) * 3;
  return `${MONTH_NAMES[first]} to ${MONTH_NAMES[first + 2]} ${year}`;
}

export type Held = "all" | "not_detained" | "detained";

export function quarterCount(q: AppealQuarter, held: Held): QuarterCount {
  return held === "all" ? q : q[held];
}
