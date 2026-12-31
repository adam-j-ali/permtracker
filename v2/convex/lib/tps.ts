/**
 * Temporary Protected Status: each country's designation as the Federal Register prints it, and the re-registration
 * window for the period in force. The switch that keeps a TPS road closed until its Privacy Policy line is live is
 * TPS_ROAD (./roadSwitches.ts).
 *
 * Every date is copied from the country's newest Federal Register notice (its citation and address beside it), or from
 * USCIS's own country page where a court moved a termination's day after the notice (./tpsDesignations.ts), never
 * worked out: a wrong re-registration date could make someone miss re-registering. Where the two disagree with nothing
 * to explain it, no day is kept. A new notice replaces its country's entry there, with the day it was read.
 *
 * Pure: the road (convex/lib/road/caseRoadView.ts), the case page and the Monday email read the same entries.
 */
import { DESIGNATIONS } from "./tpsDesignations";

/** One country's designation, from its newest Federal Register notice. */
export interface TpsDesignation {
  /** The country's two-letter code (ISO 3166-1), as the case keeps it. */
  country: string;
  /** The country as the Federal Register names it. */
  name: string;
  /** In force, or ended by a termination the notice dates. */
  status: "designated" | "terminated";
  /** The designation period the notice sets, its first and last day. */
  period: { from: string; to: string } | null;
  /** The re-registration window for that period, as the notice prints it. */
  reregistration: { opens: string; closes: string } | null;
  /** A termination's effective day. */
  endsOn: string | null;
  /** The notice these come from. */
  notice: { citation: string; published: string; url: string };
  /** USCIS's own words on its country page where they say more than the notice (a day a court moved), and the page. */
  uscis?: { words: string; updated: string; url: string };
  /** The notice's period has ended with no newer notice, and USCIS says holders keep TPS until DHS announces more. */
  continues?: true;
  /**
   * The period was extended by the law itself, since DHS decided nothing in time: nobody re-registers for it, so
   * `reregistration` is the window before it. `decisionDue` is the day the notice says DHS must decide the next one by.
   */
  extendedByItself?: { decisionDue: string };
  /** Our own article on the country's newest notice, by its address. */
  article?: string;
  /** The work permits the notice itself extended: through which day, and the "Card Expires" dates it covers. */
  workPermits?: TpsWorkPermits;
  /** The termination day the notice's own DATES line set, where a court's order or USCIS's page later moved it. */
  noticeEndsOn?: string;
  /** The court orders that moved or held the designation's dates, oldest first, each in its source's own words. */
  courts?: readonly TpsCourtOrder[];
}

/** TPS work permits a notice extends by itself (category A-12 or C-19), as its own text lists them. */
export interface TpsWorkPermits {
  through: string;
  /** Each "Card Expires" date the notice names, the latest first. */
  cardDates: readonly string[];
  /** A run of dates it names as well: on or after `from`, and before `before`. */
  cardRange?: { from: string; before: string };
}

/** One court order, as the court's docket or USCIS's country page words it. */
export interface TpsCourtOrder {
  day: string;
  court: string;
  /** What it did, quoted from the docket or USCIS's page. */
  words: string;
  /** The case, as the docket or USCIS's page cites it. */
  cites: string;
  url: string;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A case, read for its TPS country and re-registration day: any object, its other fields ignored. */
type TpsFacts = object;
const factsOf = (c: TpsFacts) => c as { tpsCountry?: unknown; tpsReregistrationDate?: unknown };

/** The newest designation for a country, or null for a country with none here. */
export function tpsDesignationOf(country: unknown): TpsDesignation | null {
  if (typeof country !== "string") return null;
  return DESIGNATIONS.find((d) => d.country === country) ?? null;
}

/** The countries a TPS case can be for, by name, for the case page's list. */
export const TPS_COUNTRY_CHOICES: readonly { value: string; label: string }[] = [...DESIGNATIONS]
  .sort((a, b) => a.name.localeCompare(b.name))
  .map((d) => ({ value: d.country, label: d.name }));

export type ReregistrationState = "upcoming" | "open" | "closed";

export interface ReregistrationWindow {
  state: ReregistrationState;
  opens: string;
  closes: string;
  /** The period the window re-registers for. */
  period: { from: string; to: string } | null;
  notice: TpsDesignation["notice"];
}

/**
 * Where a country's re-registration window stands on `today` (an Eastern day): not open yet, open (its first and last
 * day both count), or closed. Null for a country with no window in its newest notice (a termination, or none here).
 */
export function reregistrationWindow(country: unknown, today: string): ReregistrationWindow | null {
  const d = tpsDesignationOf(country);
  if (!d || d.status !== "designated" || !d.reregistration || !DAY.test(today)) return null;
  const { opens, closes } = d.reregistration;
  const state: ReregistrationState = today < opens ? "upcoming" : today > closes ? "closed" : "open";
  // The window belongs to the period before one the law extended by itself.
  return { state, opens, closes, period: d.extendedByItself ? null : d.period, notice: d.notice };
}

/**
 * Whether the person re-registered for the period in force: the day they filed is on or after its window opened. A
 * filing for an earlier period doesn't count once a newer notice sets a new window. With no window known, any saved
 * day counts: the app can't say it's for an older period.
 */
export function reregisteredForCurrentPeriod(c: TpsFacts): boolean {
  const typed = factsOf(c).tpsReregistrationDate;
  const filed = typeof typed === "string" && DAY.test(typed) ? typed : null;
  if (!filed) return false;
  const d = tpsDesignationOf(factsOf(c).tpsCountry);
  const window = d && d.status === "designated" ? d.reregistration : null;
  return window ? filed >= window.opens : true;
}

/**
 * What a notice says about work permits already issued, in one sentence, while the day it extended them to is ahead:
 * which cards still work and until when. Null with no extension, or once it has passed.
 */
export function workPermitLine(d: TpsDesignation, today: string, day: (iso: string) => string): string | null {
  const w = d.workPermits;
  if (!w || w.through < today) return null;
  const cards = w.cardDates.map(day);
  if (w.cardRange) cards.splice(1, 0, `any date from ${day(w.cardRange.from)} up to ${day(w.cardRange.before)}`);
  const last = cards[cards.length - 1]!;
  const list = cards.length === 1 ? last : cards.length === 2 ? `${cards[0]} or ${last}` : `${cards.slice(0, -1).join("; ")}; or ${last}`;
  return `A TPS work permit (category A-12 or C-19) works through ${day(w.through)} if its “Card Expires” date is ${list}.`;
}

/**
 * What an extension by the law itself means, in two sentences: how long TPS runs and that nobody re-registers for it,
 * then the day DHS has to decide by while that's ahead. Null where the period wasn't extended that way or has passed.
 */
export function extensionLines(d: TpsDesignation, today: string, day: (iso: string) => string): string[] | null {
  if (!d.extendedByItself || !d.period || d.period.to < today) return null;
  const { decisionDue } = d.extendedByItself;
  return [
    `TPS for ${d.name} is extended through ${day(d.period.to)}, and nobody has to re-register for this extension.`,
    ...(decisionDue >= today ? [`DHS has until ${day(decisionDue)} to decide whether it goes on after that.`] : []),
  ];
}

/**
 * What a TPS case's page says under its re-registration step: where the country's window stands on `today`, or its
 * last window, or the day its TPS ends, in sentences; USCIS's own words where its page says more than the notice; and
 * the notice itself. Null with no country picked, or one with no entry. `day` writes a date the way the page does.
 */
export function tpsCountryNote(
  c: TpsFacts,
  today: string,
  day: (iso: string) => string,
): { lines: string[]; uscis: TpsDesignation["uscis"] | null; notice: TpsDesignation["notice"] } | null {
  const d = tpsDesignationOf(factsOf(c).tpsCountry);
  if (!d) return null;
  const lines: string[] = [];
  if (d.status === "terminated") {
    if (!d.endsOn) lines.push(`DHS terminated TPS for ${d.name}.`);
    else lines.push(d.endsOn >= today ? `TPS for ${d.name} ends ${day(d.endsOn)}.` : `TPS for ${d.name} ended ${day(d.endsOn)}.`);
  } else {
    const w = reregistrationWindow(factsOf(c).tpsCountry, today);
    const done = reregisteredForCurrentPeriod(c);
    const extension = extensionLines(d, today, day);
    if (extension) lines.push(...extension);
    else if (w && w.state === "open" && !done) lines.push(`Re-registration for ${d.name} is open through ${day(w.closes)}.`);
    else if (w && w.state === "upcoming" && !done) lines.push(`Re-registration for ${d.name} opens ${day(w.opens)} and closes ${day(w.closes)}.`);
    else if (w) {
      const period = d.period ? `, for the period through ${day(d.period.to)}` : "";
      lines.push(`The last re-registration window for ${d.name} ran from ${day(w.opens)} to ${day(w.closes)}${period}.`);
    }
  }
  const permits = workPermitLine(d, today, day);
  if (permits) lines.push(permits);
  return { lines, uscis: d.uscis ?? null, notice: d.notice };
}

/**
 * What a TPS road's country says this week, one sentence each, for the Monday email: its re-registration window while
 * it's open or still to open and the person hasn't re-registered for it, and a termination's day while it's ahead.
 * Nothing when there's nothing to do. `day` writes a date the way the email does.
 */
export function tpsWeekLines(c: TpsFacts, today: string, day: (iso: string) => string): string[] {
  const d = tpsDesignationOf(factsOf(c).tpsCountry);
  if (!d) return [];
  const out: string[] = [];
  const w = reregistrationWindow(factsOf(c).tpsCountry, today);
  if (w && !reregisteredForCurrentPeriod(c)) {
    if (w.state === "open") out.push(`Re-registration for ${d.name} is open through ${day(w.closes)}.`);
    if (w.state === "upcoming") out.push(`Re-registration for ${d.name} opens ${day(w.opens)} and closes ${day(w.closes)}.`);
  }
  if (d.status === "terminated" && d.endsOn && d.endsOn >= today) out.push(`TPS for ${d.name} ends ${day(d.endsOn)}.`);
  return out;
}

/**
 * The dates a country's designation puts on a TPS road's last step: the window's opening and closing while the person
 * hasn't re-registered for it, and the day the period or a termination ends. Never a stage of the road: they show
 * beside the step's own dates.
 */
export function designationEvents(c: TpsFacts): { label: string; date: string }[] {
  const d = tpsDesignationOf(factsOf(c).tpsCountry);
  if (!d) return [];
  if (d.status === "terminated") return d.endsOn ? [{ label: `TPS for ${d.name} ends`, date: d.endsOn }] : [];
  const out: { label: string; date: string }[] = [];
  if (d.reregistration && !reregisteredForCurrentPeriod(c)) {
    out.push({ label: "Re-registration opens", date: d.reregistration.opens }, { label: "Re-registration closes", date: d.reregistration.closes });
  }
  // A period USCIS says goes on past its printed end has no end to show.
  if (d.period && !d.continues) out.push({ label: "TPS period ends", date: d.period.to });
  return out;
}

/** The designated countries a notice's title names, by code: "South Sudan" is never Sudan's. */
export function countriesNamedIn(title: string): string[] {
  let rest = title.toLowerCase();
  const out: string[] = [];
  const named = DESIGNATIONS.map((d) => ({ code: d.country, name: d.name.split(" (")[0]!.toLowerCase() }));
  for (const { code, name } of named.sort((a, b) => b.name.length - a.name.length)) {
    if (!rest.includes(name)) continue;
    out.push(code);
    rest = rest.split(name).join(" ");
  }
  return out;
}
