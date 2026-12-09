import type { RoadViewStep } from "@/lib/caseRoadView";
import type { SourceKind } from "@/lib/sourceKind";
import type { ReceiptVisits } from "@/lib/db/uscisSample";
import type { BlockMix } from "@/lib/uscisSample";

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
  /** The status in the agency's own words, and its group for the badge's colour. */
  status: string | null;
  grp: string | null;
  /** The day the status began ("YYYY-MM-DD"). */
  since: string | null;
  /** One line that places it: how far the agency has got for its form, or where the line is. */
  insight: string | null;
  /** Every status our sample saw it hold, for the fold. */
  road?: ReceiptVisits | null;
  /** Its receipt block's mix, for the fold. */
  block?: { id: string; mix: BlockMix } | null;
  alert: "on" | "off" | "pending";
  /** Its own page: the case's or the receipt's. */
  href: string;
}

/** A step ahead, with the window it should come in, when one can be given. */
export interface HomeNextStep {
  label: string;
  window: string | null;
  href?: string;
}

/** The cases like this person's at the step they're at. */
export interface HomePeers {
  /** One sentence: how many are past this step, and where the person stands. */
  line: string;
  /** One row per kind of source, each in the site's own words for it (src/lib/sourceView.ts): the agency's figure,
   *  our count, people's reports. A kind with nothing to say is left out, never filled in. */
  rows: { kind: SourceKind; text: string }[];
  /** Where the figures come from, in a few words. */
  source: string;
  href: string;
}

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
  /** The step the person is at, in their words ("the I-485"), and for how long. */
  now: { stepName: string; days: number | null };
  road: RoadViewStep[];
  numbers: HomeNumber[];
  peers: HomePeers | null;
  next: HomeNextStep[];
  /** The one thing to do now, when there is one. */
  doNow: { label: string; href: string } | null;
  alerts: HomeAlert[];
  /** The road is the sample case's: the account holds nothing of its own yet (src/lib/greenCard/build.ts). */
  sample?: boolean;
}

/** The page's first sentence: where the person is, and for how long. A sample's road is the sample case's, never theirs. */
export function openingLine(now: GreenCardHomeData["now"], { sample = false }: { sample?: boolean } = {}): string {
  const at = `${sample ? "The sample case is" : "You're"} at ${now.stepName}`;
  if (now.days === null) return `${at}.`;
  if (now.days <= 1) return `${at}, since today.`;
  return `${at}, ${now.days.toLocaleString("en-US")} days in.`;
}

/** A step's name inside a sentence: "Your interview" reads "your interview"; "DOL's" and "I-140" keep their case. */
export function inSentence(label: string): string {
  return /^[A-Z][a-z]/.test(label) ? label.charAt(0).toLowerCase() + label.slice(1) : label;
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
