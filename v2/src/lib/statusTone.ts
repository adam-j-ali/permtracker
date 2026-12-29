/**
 * What a DOL status means for the reader, as one of four tones, across every
 * program (PERM, wage requests, LCAs, H-2A, H-2B and CW-1). The tone only
 * colours a dot beside the status's own words; the words carry the meaning.
 *
 * "CERTIFIED - EXPIRED" is not good news (the certification lapsed), and a
 * withdrawal is the employer's choice, not DOL's verdict: both are flat.
 */
export type StatusTone = "good" | "bad" | "warn" | "flat";

const GOOD = /^(CERTIFIED|DETERMINATION ISSUED|REDETERMINATION|FULL CERTIFICATION|PARTIAL CERTIFICATION|APPROVED)\b/;
// A denial wherever DOL's words put it: its seasonal file prints "DETERMINATION ISSUED - DENIED", which GOOD's
// leading words would otherwise claim (measured Dec 1 2026). An LCA DOL invalidated is its verdict, like a revocation.
const BAD = /\bDENIED\b|^NOR ISSUED\b|REJECTED|REVOKED|INVALIDATED/;
const WARN = /RFI|ON HOLD|\bNOD\b|\bNORD\b|AUDIT|APPEAL|REVIEW REQUESTED|REQUEST FOR REVIEW/;

export function statusTone(status: string | null | undefined): StatusTone {
  const u = (status ?? "").trim().toUpperCase();
  if (!u) return "flat";
  if (u.includes("EXPIRED")) return "flat";
  // DOL taking a certification back is its verdict against the employer;
  // the employer withdrawing one it was granted is the employer's choice.
  if (BAD.test(u)) return "bad";
  if (u.includes("WITHDRAWN")) return "flat";
  if (GOOD.test(u)) return "good";
  if (WARN.test(u)) return "warn";
  return "flat";
}

/**
 * The soft fill a status chip carries in the data section's case tables
 * (round 3, Oct 15 2026). It answers one question, where the case stands with
 * DOL, so it reads differently from `statusTone`: a certification that later
 * lapsed was still certified (the chip's words say it expired), and a
 * withdrawal gets its own colour because it's the employer's step, not DOL's.
 *
 * - wait: in DOL's line (analyst review, in process, accepted, received)
 * - good: certified, determination issued, approved
 * - withdrawn: the employer took it back
 * - bad: denied, rejected, revoked
 * - aside: out of filing order (on hold, RFI, NOD, audit, appeal, review)
 * - flat: decided some other way (archived, a Board ruling) or no status
 *
 * Anything unrecognised reads as waiting, the same safe default the sweep
 * uses for a status it doesn't know.
 */
export type CaseStatusTint = "wait" | "good" | "withdrawn" | "bad" | "aside" | "flat";

const DECIDED_OTHER = /^(ARCHIVED|CLOSED|RETURNED)\b|\b(AFFIRMED|DISMISSED|OVERTURNED)$/;
const DETERMINATION_STANDS = /(AFFIRMED|MODIFIED) DETERMINATION$/;
const OUT_OF_ORDER = /RECONSIDERATION|BALCA|CENTER DIRECTOR REVIEW|\bNRM\b/;

/**
 * `caseStatusTint` as data: tried in order on the upper-cased status, the first match wins, no match is "wait" and
 * an empty status "flat". The case index's builder applies the same list (exported to scripts/data/status_groups.json
 * by src/lib/caseIndex/statusGroups.ts), so the list is the rule and the function only walks it. Every pattern is
 * plain enough to read the same in Python's `re`.
 */
export const CASE_STATUS_TINT_RULES: readonly { re: RegExp; tint: CaseStatusTint }[] = [
  { re: BAD, tint: "bad" },
  { re: /WITHDRAWN/, tint: "withdrawn" },
  { re: GOOD, tint: "good" },
  { re: DETERMINATION_STANDS, tint: "good" },
  // A Board ruling ("BALCA AFFIRMED") is decided; "PENDING BALCA" is not.
  { re: DECIDED_OTHER, tint: "flat" },
  { re: WARN, tint: "aside" },
  { re: OUT_OF_ORDER, tint: "aside" },
];

/** A word no rule matches reads as waiting, the same safe default the sweep uses for a status it doesn't know. */
export const CASE_STATUS_TINT_FALLBACK: CaseStatusTint = "wait";

export function caseStatusTint(status: string | null | undefined): CaseStatusTint {
  const u = (status ?? "").trim().toUpperCase();
  if (!u) return "flat";
  return CASE_STATUS_TINT_RULES.find((r) => r.re.test(u))?.tint ?? CASE_STATUS_TINT_FALLBACK;
}

/** Each tint's fill: a pastel wash under ink words, in both themes. */
/** A small square that marks a status beside its word: the chart fills, strong enough to read as a shape on paper. */
export const CASE_STATUS_MARK: Record<CaseStatusTint, string> = {
  wait: "bg-chart-yellow",
  good: "bg-chart-green",
  withdrawn: "bg-chart-purple",
  bad: "bg-chart-red",
  aside: "bg-chart-blue",
  flat: "bg-chart-sage",
};

/** A status's colour as a bar: the meaning its soft chip carries, a shade deeper. */
export const CASE_STATUS_BAR: Record<CaseStatusTint, string> = {
  wait: "bg-chart-yellow",
  good: "bg-chart-green",
  withdrawn: "bg-chart-purple",
  bad: "bg-chart-red",
  aside: "bg-chart-blue",
  flat: "bg-chart-sage",
};

export const CASE_STATUS_FILL: Record<CaseStatusTint, string> = {
  wait: "bg-soft-wait",
  good: "bg-soft-good",
  withdrawn: "bg-soft-purple",
  bad: "bg-soft-bad",
  aside: "bg-soft-info",
  flat: "bg-muted",
};

/** DOL's acronyms, which stay in capitals whatever the casing around them. */
const STATUS_ACRONYMS = /\b(rfi|nord|nod|nor|nrm|balca|co)\b/gi;

/** A DOL status as a name ("Analyst Review", "RFI Issued"): each word capitalised, DOL's acronyms kept. */
export function prettyStatus(status: string): string {
  return status
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .replace(STATUS_ACRONYMS, (m) => m.toUpperCase());
}

/** The badge on a finished case: DOL's own word for it, in that word's colour. */
export function statusVerdict(status: string): { verdict: string; direction: "good" | "bad" | "withdrawn" | "flat" } {
  const tint = caseStatusTint(status);
  return { verdict: prettyStatus(status), direction: tint === "good" || tint === "bad" || tint === "withdrawn" ? tint : "flat" };
}

/** One decision's words, live or in DOL's files: the seasonal files print "DETERMINATION ISSUED - CERTIFICATION" for a full one. */
const decisionWords = (s: string) => {
  const w = s.toUpperCase().replace(/^\s*DETERMINATION ISSUED\s*-\s*/, "").replace(/\([^)]*\)/g, "").replace(/[^A-Z]+/g, " ").trim();
  return w === "CERTIFICATION" ? "FULL CERTIFICATION" : w;
};

/** Whether DOL's file records the status shown, so its decision day is that status's day; a later status has its own. */
export function sameDecision(live: string | null | undefined, filed: string | null | undefined): boolean {
  return !!live && !!filed && decisionWords(live) === decisionWords(filed);
}

/** Whether the decision DOL's file records still stands behind the status shown: the same one, or that one since expired or withdrawn. */
export function decisionStands(live: string | null | undefined, filed: string | null | undefined): boolean {
  return sameDecision(live, filed) || (!!live && !!filed && decisionWords(live).startsWith(`${decisionWords(filed)} `));
}
