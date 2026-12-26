/**
 * Follow a law firm by email: one email each time DOL's quarterly file adds PERM cases the firm filed.
 *
 * A KIND OF THE EMPLOYER FOLLOW, held in the same table (`employerAlerts`), with the same confirm click, budget,
 * unsubscribe and settings row (convex/employerAlerts.ts). Its row's `slug` is `firm:<the firm's page>`, a key no
 * employer's slug can take (a slug holds no colon), so the two never meet.
 *
 * NOT CASE BY CASE, because the source can't say it: DOL's live case service names the employer on a waiting case and
 * never the firm. The firm is printed only in the quarterly file, on cases already decided. So the news is the file.
 *
 * Off until the Privacy Policy names it (FIRM_FOLLOW_OPEN). While off no follow is taken and none is sent.
 *
 * Pure apart from the switch, so the pages' forms and the emails read the same words.
 */
import { formatInt } from "./format";
import { MONTH_NAMES } from "./months";

const FIRM_KEY = "firm:";

export const firmFollowOpen = (): boolean => process.env.FIRM_FOLLOW_OPEN === "on";

export const firmFollowKey = (slug: string): string => `${FIRM_KEY}${slug}`;

/** The firm's page slug when a follow is a firm's, else null. */
export const firmOfFollow = (key: string): string | null => (key.startsWith(FIRM_KEY) ? key.slice(FIRM_KEY.length) : null);

export const FIRM_FOLLOW_PROMISE =
  "We'll email you when DOL's quarterly file adds PERM cases this firm filed: how many were decided, and how. That's four times a year at most. DOL doesn't name the firm on a case that's still waiting, so we can't tell you sooner.";

export const firmFollowFooter = (name: string): string =>
  `You follow ${name} on PERM Tracker. We write when DOL's quarterly file adds PERM cases it filed.`;

export const FIRM_CLOSING =
  "These are the results DOL printed for cases already decided. DOL gives no reason for them, and neither do we. One case's result doesn't predict another's.";

export interface FirmQuarter {
  /** The quarter's last day, "2026-09-30". */
  end: string;
  certified: number;
  denied: number;
  withdrawn: number;
}

/** The quarter a day is in, first day to last, or null for anything that isn't a day. */
export function quarterOf(day: string): { start: string; end: string } | null {
  const m = /^(\d{4})-(\d{2})-\d{2}$/.exec(day);
  const month = m ? Number(m[2]) : 0;
  if (!m || month < 1 || month > 12) return null;
  const last = Math.ceil(month / 3) * 3;
  const two = (n: number) => String(n).padStart(2, "0");
  return { start: `${m[1]}-${two(last - 2)}-01`, end: `${m[1]}-${two(last)}-${last === 3 || last === 12 ? 31 : 30}` };
}

/** "July to September 2026". */
export function quarterWords(end: string): string {
  const month = Number(end.slice(5, 7));
  return `${MONTH_NAMES[month - 3]} to ${MONTH_NAMES[month - 1]} ${end.slice(0, 4)}`;
}

/** The key a quarter is told under (`toldMoves`). */
export const firmQuarterKey = (end: string): string => `firm|${end}`;

/** The email's one line for a quarter, or null when the file holds no case the firm filed. */
export function firmQuarterSentence(q: FirmQuarter): string | null {
  const told = firmQuarterTold(q);
  return told ? `${told.head}: ${told.split.map((p) => p.label).join(", ")}` : null;
}

/** The same sentence in its parts, for the email: the count its heading gives, then how the cases ended, drawn as bars. */
export function firmQuarterTold(q: FirmQuarter) {
  const total = q.certified + q.denied + q.withdrawn;
  if (total === 0) return null;
  const split = [
    { n: q.certified, label: `${formatInt(q.certified)} certified`, fill: "good" as const },
    { n: q.denied, label: `${formatInt(q.denied)} denied`, fill: "bad" as const },
    { n: q.withdrawn, label: `${formatInt(q.withdrawn)} withdrawn`, fill: "withdrawn" as const },
  ].filter((p) => p.n > 0);
  return { head: `${formatInt(total)} of its PERM cases ${total === 1 ? "was" : "were"} decided in ${quarterWords(q.end)}`, split };
}
