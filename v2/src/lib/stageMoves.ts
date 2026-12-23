/**
 * Where each review stage leads, from the moves our own sweep saw, and how the
 * RFIs it watched DOL issue stand now.
 *
 * A plain module (no `server-only`) so the unit project tests it; the page reads
 * the doc through `src/lib/db/stageStats.ts`. Every figure is a count of status
 * changes our sweep recorded since its event log opened in late August 2026, of
 * every PERM case, not a watch list. Destinations only: a stage's exits are
 * counted whether or not we saw the case arrive, which is right for "where it
 * goes" and says nothing about how long it stays (that's `stageDurationFor`).
 */

import { prettyStatus } from "@/lib/statusTone";

export interface Move {
  from: string;
  to: string;
  n: number;
}

/** What a destination means for the case, as a chart colour's meaning. */
export type MoveTone = "good" | "line" | "bad" | "withdrawn" | "aside" | "other";

const TONE: Record<string, MoveTone> = {
  CERTIFIED: "good",
  "ANALYST REVIEW": "line",
  "IN PROCESS": "line",
  DENIED: "bad",
  "NORD ISSUED": "bad",
  "DENIED - BALCA DISMISSED": "bad",
  "DENIED - BALCA AFFIRMED": "bad",
  WITHDRAWN: "withdrawn",
  "RECONSIDERATION APPEALS": "aside",
  "BALCA APPEALS": "aside",
  "REQUEST FOR REVIEW": "aside",
  "APPLICATION ON HOLD": "aside",
  "RFI ISSUED": "aside",
  "PENDING AUDIT RESPONSE": "aside",
};

/** The chart fill for each tone (the soft chart tokens in globals.css). */
export const MOVE_FILL: Record<MoveTone, string> = {
  good: "bg-chart-green",
  line: "bg-chart-yellow",
  bad: "bg-chart-red",
  withdrawn: "bg-chart-purple",
  aside: "bg-chart-blue",
  other: "bg-chart-sage",
};

const LABEL: Record<string, string> = {
  "ANALYST REVIEW": "Back to analyst review",
  "IN PROCESS": "Back in process",
  CERTIFIED: "Certified",
  DENIED: "Denied",
  WITHDRAWN: "Withdrawn",
  "NORD ISSUED": "NORD issued",
  "RECONSIDERATION APPEALS": "Reconsideration requested",
  "BALCA APPEALS": "Appealed to BALCA",
  "REQUEST FOR REVIEW": "Request for review",
  "APPLICATION ON HOLD": "Put on hold",
  "RFI ISSUED": "RFI issued",
  "PENDING AUDIT RESPONSE": "Audit",
  "DENIED - BALCA DISMISSED": "Denied, BALCA dismissed",
  "DENIED - BALCA AFFIRMED": "Denied, BALCA affirmed",
  "CERTIFIED - EXPIRED": "Certification expired",
};

export function moveLabel(status: string): string {
  return LABEL[status.trim().toUpperCase()] ?? prettyStatus(status);
}

export function moveTone(status: string): MoveTone {
  return TONE[status.trim().toUpperCase()] ?? "other";
}

export interface MoveRow {
  to: string;
  label: string;
  n: number;
  share: number;
  tone: MoveTone;
}

/** Fewer moves than this out of a stage and its shares are an anecdote. */
export const MIN_MOVES = 20;
/** A destination under this share folds into "Somewhere else". */
const MINOR_SHARE = 0.02;

/** Where cases leaving `from` went, largest first, or null with too few moves. */
export function movesFrom(exits: readonly Move[], from: string): { total: number; rows: MoveRow[] } | null {
  const key = from.trim().toUpperCase();
  const out = exits.filter((m) => m.from.trim().toUpperCase() === key && m.to.trim().toUpperCase() !== key && m.n > 0);
  const total = out.reduce((n, m) => n + m.n, 0);
  if (total < MIN_MOVES) return null;
  const rows: MoveRow[] = [];
  let other = 0;
  for (const m of [...out].sort((a, b) => b.n - a.n)) {
    const share = m.n / total;
    if (share < MINOR_SHARE && out.length > 3) {
      other += m.n;
      continue;
    }
    rows.push({ to: m.to, label: moveLabel(m.to), n: m.n, share, tone: moveTone(m.to) });
  }
  if (other > 0) rows.push({ to: "OTHER", label: "Somewhere else", n: other, share: other / total, tone: "other" });
  return { total, rows };
}

const WITH_BALCA = new Set(["REQUEST FOR REVIEW", "BALCA APPEALS"]);

type Standing = "certified" | "denied" | "withdrawn" | "dol" | "balca" | "here";

const STANDING: readonly { key: Standing; label: string; tone: MoveTone }[] = [
  { key: "certified", label: "Certified", tone: "good" },
  { key: "denied", label: "Denied, final", tone: "bad" },
  { key: "withdrawn", label: "Withdrawn", tone: "withdrawn" },
  { key: "dol", label: "Back with DOL", tone: "other" },
  { key: "balca", label: "With BALCA for review", tone: "aside" },
  { key: "here", label: "Still at this step", tone: "line" },
];

/**
 * How every case that was at a step since our record began stands today: the ones still there, and the ones that left
 * by the status they hold now, each case once. A refused reconsideration still has a review open to it, so from that
 * step a NORD counts with BALCA's and the label says so. Null under `MIN_MOVES` cases, or while none has left.
 */
export function standingNow(
  status: string,
  here: number,
  exits: readonly { caseNumber: string; to: string; nowStatus: string | null }[],
): { total: number; rows: MoveRow[] } | null {
  const step = status.trim().toUpperCase();
  const reconsidering = step === "RECONSIDERATION APPEALS";
  const n: Record<Standing, number> = { certified: 0, denied: 0, withdrawn: 0, dol: 0, balca: 0, here };
  const seen = new Set<string>();
  for (const e of exits) {
    const now = (e.nowStatus ?? e.to).trim().toUpperCase();
    // Back at the step, so already counted among the ones still there.
    if (now === step || seen.has(e.caseNumber)) continue;
    seen.add(e.caseNumber);
    if (now.startsWith("CERTIFIED")) n.certified++;
    else if (now.startsWith("DENIED")) n.denied++;
    else if (now === "WITHDRAWN") n.withdrawn++;
    else if (WITH_BALCA.has(now) || (reconsidering && now === "NORD ISSUED")) n.balca++;
    else n.dol++;
  }
  const total = seen.size + here;
  if (seen.size === 0 || total < MIN_MOVES) return null;
  const rows = STANDING.filter((r) => n[r.key] > 0).map((r) => ({
    to: r.key,
    label: r.key === "balca" && reconsidering ? "Refused, a review still open" : r.label,
    n: n[r.key],
    share: n[r.key] / total,
    tone: r.tone,
  }));
  return { total, rows };
}

/**
 * Motions to reconsider, decided: granted (certified outright, or sent back
 * into review or on hold) against refused (a NORD or a denial). A move to BALCA
 * or a request for review is neither and is left out of both. The two halves of
 * granted are kept apart: certified outright is the strict figure other sites
 * print, and a case put on hold may not mean the motion was granted.
 */
export function reconsiderationOutcome(
  exits: readonly Move[],
): { decided: number; granted: number; refused: number; grantedShare: number; certified: number; reopened: number; certifiedShare: number } | null {
  const GRANTED = new Set(["CERTIFIED", "ANALYST REVIEW", "IN PROCESS", "APPLICATION ON HOLD"]);
  let granted = 0;
  let certified = 0;
  let refused = 0;
  for (const m of exits) {
    if (m.from.trim().toUpperCase() !== "RECONSIDERATION APPEALS") continue;
    const to = m.to.trim().toUpperCase();
    if (GRANTED.has(to)) granted += m.n;
    if (to === "CERTIFIED") certified += m.n;
    else if (to === "NORD ISSUED" || to.startsWith("DENIED")) refused += m.n;
  }
  // Shares of the reconsiderations DOL acted on (granted plus refused), not an approval rate over PERM decisions.
  const moves = granted + refused;
  if (moves < MIN_MOVES) return null;
  return { decided: moves, granted, refused, grantedShare: granted / moves, certified, reopened: granted - certified, certifiedShare: certified / moves };
}

export interface OutcomeCounts {
  certified: number;
  denied: number;
  withdrawn: number;
  other: number;
}

/** The RFIs our sweep watched DOL issue (`stage_stats.rfiPath`). */
export interface RfiPath {
  /** The first day counted, `YYYY-MM-DD`: an RFI already open before it has no known start. */
  since: string | null;
  entered: number;
  inRfi: number;
  repliedWaiting: number;
  decided: OutcomeCounts;
  /** Decided after the case left RFI for review (the reply was in). */
  afterReply: OutcomeCounts;
}

const count = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? x : null);

function outcomes(x: unknown): OutcomeCounts | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  const c = count(o.certified);
  const d = count(o.denied);
  const w = count(o.withdrawn);
  const r = count(o.other) ?? 0;
  return c === null || d === null || w === null ? null : { certified: c, denied: d, withdrawn: w, other: r };
}

export function sumOutcomes(o: OutcomeCounts): number {
  return o.certified + o.denied + o.withdrawn + o.other;
}

/** The doc's RFI path, or null when it's missing or doesn't add up. */
export function parseRfiPath(x: unknown): RfiPath | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  const entered = count(o.entered);
  const inRfi = count(o.inRfi);
  const repliedWaiting = count(o.repliedWaiting);
  const decided = outcomes(o.decided);
  const afterReply = outcomes(o.afterReply);
  if (entered === null || inRfi === null || repliedWaiting === null || !decided || !afterReply) return null;
  // Every RFI sits in exactly one place; a doc that doesn't add up isn't shown.
  if (inRfi + repliedWaiting + sumOutcomes(decided) !== entered) return null;
  if (sumOutcomes(afterReply) > sumOutcomes(decided)) return null;
  return {
    since: typeof o.since === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.since) ? o.since : null,
    entered,
    inRfi,
    repliedWaiting,
    decided,
    afterReply,
  };
}
