import type { RoadViewStep } from "@/lib/caseRoadView";
import type { StepInquiry } from "@/lib/caseInquiry";
import type { SourceKind } from "@/lib/sourceKind";
import type { ReceiptVisits } from "@/lib/db/uscisSample";
import type { LineAheadRow } from "@/lib/queueAhead";
import type { BlockMix } from "@/lib/uscisSample";
import type { CaseName } from "@/lib/myCase/whose";
import type { FinalActionReading, PeerSpread } from "@/lib/greenCard/pictures";
import type { LongWait } from "@/lib/greenCard/answer";
import type { StepWindow } from "@/lib/greenCard/window";
import type { NvcOwnDay } from "@/lib/nvcOwnDay";
import { formatInt } from "@/lib/format";
import { MONTH_NAMES } from "@convex/lib/months";
import { DAYS_PER_MONTH_2DP } from "@convex/lib/time";
import { lowerFirst } from "@convex/lib/format";

/**
 * What "Your green card" shows a person waiting on their own case: the home that answers where they are, how long it
 * should take, how they compare and what's next. Everything the display needs comes in this one shape, so the page
 * can be drawn from sample people (its stories) as easily as from an account (its container).
 */

/** One number the person follows: a DOL case (PERM, wage request) or a USCIS receipt. */
export interface HomeNumber {
  key: string;
  kind: "case" | "receipt";
  /** The form or program, as people say it: "PERM", "I-140", "I-485", "I-765". */
  form: string;
  number: string;
  /** The status in the agency's own words, and a receipt's group for its badge (a DOL status is its own badge). */
  status: string | null;
  grp: string | null;
  /** The day the status began ("YYYY-MM-DD"). */
  since: string | null;
  /** One line that places it: how far the agency has got for its form, or where the line is. */
  insight: string | null;
  /** Every status our sample saw it hold, for the fold. */
  road?: ReceiptVisits | null;
  /** The cases of its own form received the same days, for the fold (its receipt block's, src/lib/myReceipts.ts). */
  block?: { id: string; form: string; mix: BlockMix } | null;
  alert: "on" | "off" | "pending";
  /** Its own page: the case's or the receipt's. */
  href: string;
  /** Where its own days sit against the usual for its form and step, in one sentence, the usual dated (`compareLine`). */
  compare?: string | null;
  /** The same in a few words, for a list read at a glance (`compareBrief`). */
  brief?: CompareBrief | null;
  /** The id of the saved case it's on, for keeping a case's numbers together; absent for a receipt only followed. */
  caseId?: string | null;
  /** The case it's on, named, when the account holds more than one (src/lib/myCase/whose.ts); absent otherwise. */
  whose?: CaseName | null;
}

/** A fact about the person that dates the steps ahead, asked for right where it's missed (NextSteps). */
export type HomeFact = "ebCategory" | "familyCategory" | "countryOfBirth";

const FACT_WORDS: Record<HomeFact, string> = { ebCategory: "green card category", familyCategory: "family category", countryOfBirth: "country of birth" };

/** What a step says in place of a date while the case lacks the facts that would date it. */
export const dependsOn = (facts: readonly HomeFact[]): string => `Depends on your ${facts.map((f) => FACT_WORDS[f]).join(" and ")}`;

/** A step ahead, with the window it should come in, when one can be given. */
export interface HomeNextStep {
  /** The road's own step (convex/lib/road/caseRoadView.ts), for its picture. */
  key: string;
  label: string;
  window: string | null;
  /** What the window rests on, in a few words; or, with no window, why there's none or what to add for one. */
  note?: string | null;
  /** The fact the case is missing that would date it; its note says it in words. */
  asks?: HomeFact;
  /** With no window of its own: how long the step usually takes, and whose figure that is, dated. */
  usual?: { figure: string; source: string } | null;
  href?: string;
}

/**
 * Where the person stands in a line ahead of them: DOL's line for their PERM or wage request, or the green card line
 * for their priority date. With nothing to place them by, `ahead` is null and the one line says what to add.
 */
export interface HomePlace {
  key: "perm" | "pwd" | "line";
  title: string;
  /** How many are ahead ("18,240", "41,000 to 58,000") and what they are. */
  ahead: { figure: string; words: string } | null;
  /** The share of DOL's line they're ahead of ("72%") and what it's a share of; absent when it can't be counted. */
  behind?: { figure: string; words: string } | null;
  /** The estimate, or why there's none, a sentence or two each. */
  lines: string[];
  /** How the figures were counted, dated: small print under them, never a card's only words. */
  source?: string;
  /** The filing months ahead of a PERM or a wage request in DOL's line, the case page's queue bar, with DOL's pace a day. */
  months?: LineAheadRow[] | null;
  perDay?: number | null;
  /** The green card line's priority date against this month's Final Action cutoff, for its bar (src/lib/greenCard/pictures.ts). */
  bulletin?: FinalActionReading | null;
  /**
   * The line can't be read until the case holds one more fact, and `lines` says which: a fact about the person, the day
   * the first form was filed ("filed"), or that day while the form isn't in yet ("later": nothing to add).
   */
  asks?: HomeFact | "filed" | "later";
  href: string;
}

/** Every sentence a place holds, how it was counted last. */
export const placeWords = (p: Pick<HomePlace, "lines" | "source">): string[] => (p.source ? [...p.lines, p.source] : p.lines);

/**
 * Whether a place has anything to show in a card of its own, under an answer card that said `said` and the count ahead:
 * a picture, or a sentence not said yet. How it was counted is never enough: a card holding only that is an empty box.
 */
export const placeShows = (p: HomePlace, said: string | null): boolean => !!p.months?.length || !!p.bulletin || p.lines.some((l) => l !== said);

/** The cases like this person's at the step they're at. */
export interface HomePeers {
  /** One sentence: how many are past this step, and where the person stands. */
  line: string;
  /** The share of the group already decided, 0 to 1, for the bar under the sentence; null when the sentence isn't a
   *  share (a consulate's scheduling month). */
  share: number | null;
  /** Where the person's own case is in that group: still waiting, decided with a good outcome (so ahead of the ones
   *  still waiting), decided otherwise, or unknown. A denial is never "ahead". */
  standing: PeerStanding | null;
  /** People's reported days for the step (the middle half and the median) with the person's own days so far, for the
   *  spread under the sentence; absent when the group is a month's decided share rather than days. */
  spread?: PeerSpread | null;
  /** One row per kind of source, each in the site's own words for it (src/lib/sourceView.ts): the agency's figure,
   *  our count, people's reports. A kind with nothing to say is left out, never filled in. */
  rows: { kind: SourceKind; text: string }[];
  /** Where the figures come from, in a few words. */
  source: string;
  href: string;
}

export type PeerStanding = "waiting" | "ahead" | "decided";

/** Something the person follows, and how it reaches them. */
export interface HomeAlert {
  label: string;
  email: boolean;
  phone: boolean;
  telegram: boolean;
  href: string;
}

export interface GreenCardHomeData {
  firstName: string | null;
  /**
   * The step the person is at, in their words ("the I-485"), and for how long. `stopped`: a denial or a
   * revocation ended the road at that step. Null when nothing saved says which step it is (a followed receipt no green card road files).
   */
  now: { stepName: string | null; days: number | null; stopped?: true };
  road: RoadViewStep[];
  numbers: HomeNumber[];
  peers: HomePeers | null;
  next: HomeNextStep[];
  /** The one thing to do now, when there is one. */
  doNow: { label: string; href: string } | null;
  /** What DOL did this week with the cases of the employer on the person's road, one sentence each (the Monday
   *  email's lines, convex/lib/digestRoads.ts employerWeekLines); absent with no move this week. */
  employer?: { name: string; href: string | null; lines: string[] } | null;
  alerts: HomeAlert[];
  /** The road is the sample case's: the account holds nothing of its own yet (src/lib/greenCard/build.ts). */
  sample?: boolean;
  /** When the step the person is at should end, in one sentence under it on the road; null with no honest estimate. */
  nowLine?: string | null;
  /** The window `nowLine` says, as days, with the day it was read against: the bar under the line (./window.ts). */
  nowWindow?: (StepWindow & { today: string }) | null;
  /** DOL's line has passed the step they're at and no day can be named: since when it has waited. */
  nowLong?: LongWait | null;
  /** `nowLine` is the National Visa Center's answer for the case's own day (src/lib/nvcOwnDay.ts). */
  nvc?: NvcOwnDay | null;
  /** Their place in the lines ahead of them (src/lib/greenCard/forecast.ts). */
  places?: HomePlace[];
  /** Whether each pending USCIS step on the road can be asked about yet (src/lib/caseInquiry.ts). */
  inquiries?: StepInquiry[];
  /**
   * The case the road, its estimate, what's next, people like you, the to-do and the employer's week are all read
   * from, named, when the account holds more than one: every one of those lines says it's for this case. Absent when
   * the account holds one, or the road isn't one case's (receipts alone, the sample).
   */
  whose?: CaseName | null;
}

/** "2027-01-13" or "2027-01" to "January 2027"'s parts. */
const monthParts = (iso: string) => ({ name: MONTH_NAMES[Number(iso.slice(5, 7)) - 1] ?? iso, year: iso.slice(0, 4) });

/**
 * A window by its months: "January to March 2027", "December 2026 to April 2027", one month alone when both ends fall
 * in it. Takes days ("YYYY-MM-DD") or months ("YYYY-MM").
 */
export function monthWindow(from: string, to: string): string {
  const a = monthParts(from);
  const b = monthParts(to);
  if (from.slice(0, 7) === to.slice(0, 7)) return `${a.name} ${a.year}`;
  return a.year === b.year ? `${a.name} to ${b.name} ${b.year}` : `${a.name} ${a.year} to ${b.name} ${b.year}`;
}

/**
 * A window said from today. One that has already started reads by its end: "by the end of December 2026" when it ends
 * this month, "by April 2027" when later (on Dec 15 2026, "November to December 2026" read as if it lay ahead). Any
 * other as `monthWindow`. Days or months, like monthWindow.
 */
export function windowFromToday(from: string, to: string, today: string): string {
  const started = from.slice(0, 7) < today.slice(0, 7) || (from.length > 7 && from <= today);
  if (started && to.slice(0, 7) >= today.slice(0, 7) && from.slice(0, 7) !== to.slice(0, 7)) {
    const end = monthParts(to);
    return to.slice(0, 7) === today.slice(0, 7) ? `by the end of ${end.name} ${end.year}` : `by ${end.name} ${end.year}`;
  }
  return monthWindow(from, to);
}

/**
 * The usual time for a number's form and step: a span most cases fell in ("range", in days: DOL's newest decisions, the
 * middle half people reported), or a time most are decided within ("within": USCIS's posted time, `limitDays` its
 * longest end in days and `text` how it's said). `of` finishes the sentence, dated.
 */
export type UsualTime =
  | { kind: "range"; low: number; high: number; of: string }
  | { kind: "within"; limitDays: number; text: string; of: string };

/** Months as USCIS posts them, in days: the plan's own month length. */
export const monthsInDays = (months: number) => Math.round(months * DAYS_PER_MONTH_2DP);
/** Days as whole months, for a step's usual length. */
export const daysInMonths = (days: number) => Math.round(days / DAYS_PER_MONTH_2DP);

/**
 * Where one number's own days sit against the usual, in one sentence: "328 days in, short of the 430 to 520 days that
 * 8 in 10 of the PERM cases DOL decided on Dec 8, 2026 had waited." `days` is a range when the day it was filed is only
 * known within a few (a receipt block's received days); its middle places it.
 */
export function compareLine(own: { days: [number, number]; decided: boolean }, usual: UsualTime): string {
  const [a, b] = own.days;
  const count = a === b ? formatInt(a) : `${formatInt(a)} to ${formatInt(b)}`;
  const unit = a === b && a === 1 ? "day" : "days";
  const lead = own.decided ? `Decided in ${count} ${unit}` : `${count} ${unit} in`;
  const mid = (a + b) / 2;
  if (usual.kind === "within") {
    return `${lead}, ${mid <= usual.limitDays ? "inside" : "past"} the ${usual.text} ${usual.of}.`;
  }
  const where =
    mid < usual.low
      ? own.decided ? "quicker than" : "short of"
      : mid <= usual.high
        ? "within"
        : own.decided ? "longer than" : "past";
  // Whole days: an agency's median of medians carries decimals (176.552).
  return `${lead}, ${where} the ${formatInt(Math.round(usual.low))} to ${formatInt(Math.round(usual.high))} days ${usual.of}.`;
}

/** A number's days against the usual at a glance; `past` when it has waited longer than most. */
export interface CompareBrief {
  words: string;
  past: boolean;
}

/** `compareLine`'s answer in a few words: "299 days in, within the usual time", or how long a decided one took. */
export function compareBrief(own: { days: [number, number]; decided: boolean }, usual: UsualTime): CompareBrief {
  const [a, b] = own.days;
  const days = `${a === b ? formatInt(a) : `${formatInt(a)} to ${formatInt(b)}`} ${a === b && a === 1 ? "day" : "days"}`;
  if (own.decided) return { words: `Decided in ${days}`, past: false };
  const mid = (a + b) / 2;
  const past = mid > (usual.kind === "within" ? usual.limitDays : usual.high);
  const where = past ? "past" : usual.kind === "range" && mid < usual.low ? "short of" : "within";
  return { words: `${days} in, ${where} the usual time`, past };
}

/** The page's first sentence: where the person is, and for how long. A sample's road is the sample case's, never theirs. */
export function openingLine(now: GreenCardHomeData["now"], { sample = false }: { sample?: boolean } = {}): string | null {
  if (now.stepName === null) return null;
  if (now.stopped) return `${sample ? "The sample case" : "Your case"} stopped at ${now.stepName}.`;
  const at = `${sample ? "The sample case is" : "You're"} at ${now.stepName}`;
  if (now.days === null) return `${at}.`;
  if (now.days <= 1) return `${at}, since today.`;
  return `${at}, ${now.days.toLocaleString("en-US")} days in.`;
}

/** A step's name inside a sentence: "Your interview" reads "your interview"; "DOL's" and "I-140" keep their case. */
export function inSentence(label: string): string {
  return lowerFirst(label);
}

/** The sentence under the road: the next step and its window. */
export function nextLine(next: HomeNextStep | undefined): string | null {
  if (!next) return null;
  const what = inSentence(next.label);
  return next.window ? `Next: ${what}, likely ${next.window}.` : `Next: ${what}.`;
}

/** Which channels reach the person for one alert, in words. */
export function channelWords(a: Pick<HomeAlert, "email" | "phone" | "telegram">): string {
  const on = [a.email ? "email" : null, a.phone ? "phone" : null, a.telegram ? "Telegram" : null].filter(
    (x): x is string => x !== null,
  );
  if (on.length === 0) return "Off";
  if (on.length === 1) return `By ${on[0]}`;
  return `By ${on.slice(0, -1).join(", ")} and ${on[on.length - 1]}`;
}
