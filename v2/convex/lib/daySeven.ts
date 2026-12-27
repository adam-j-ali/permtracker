/**
 * The day-7 email's words: one email to each account a week after it was made, written around the person's own case,
 * ending with one question a person answers by reply (convex/daySevenEmail.ts sends it).
 *
 * Three versions, worked out from the account's cases:
 * - **road**: someone waiting on their own green card who keeps a road. Its title and the step it's on, as the case's
 *   page and the Monday email name them (`digestRoadsOf`, `nowStepLabel`), what happens on that step (the planner's
 *   own words, `PLAN_STAGES`), when it was filed beside the month DOL is deciding while it waits there (`dolPlaceLine`),
 *   and what we watch for it.
 * - **cases**: a case manager, or someone waiting who keeps no green card road (their own H-1B). How many cases they
 *   saved, the next deadline the central rules find (`extractReminderDeadlines`), and what we watch.
 * - **none**: an account with no case at all, which gets a short version asking it to add one.
 *
 * An account whose only case is the onboarding sample gets the version that invites adding a case.
 *
 * Every watch line says only what the account's own switches make true: DOL's record is checked for a case that carries
 * a DOL case number unless the person switched checks off, a change is emailed only when case update emails are on,
 * reminders only when they're on, and the Monday summary only while it goes every week. Nothing to say, say nothing: a
 * version with nothing to watch shows no watch lines.
 *
 * Pure, so the sender and its tests share it.
 */
import type { Side } from "./audience";
import { caseInSentence } from "./caseLabel";
import { digestRoadsOf, type DigestRoadCase } from "./digestRoads";
import type { DolLines } from "./dolCheck";
import { dolPlaceLine } from "./dolPlace";
import { deadlineRowName, type DigestRoadTrack } from "./digestHelpers";
import { CONSULAR_STAGE, PLAN_STAGES } from "./perm/calculators/greenCardPlan";
import { extractReminderDeadlines } from "./perm/deadlines";
import type { LooseDeadlineCaseData } from "./perm/deadlines/buildDeadlineInput";
import { caseRoadView, stepAt } from "./road/caseRoadView";
import { ROAD } from "./road/steps";
import { dayFromNumber, dayNumber, formatWeekdayDay } from "./time";
import { normaliseFlagCaseNumber } from "../../src/lib/flagCaseNumber";
import { whileSwitchesOpen, type EmailedDeadlineSwitches } from "./switchedDeadlines";
import { withPersonalDocDatesWhileOpen } from "./personalDocDates";

/** Days from sign-up to the email. */
export const DAY_SEVEN_AFTER_DAYS = 7;

/** The Eastern day whose sign-ups are owed their email on `today`. */
export function signupDayFor(today: string): string {
  return dayFromNumber(dayNumber(today) - DAY_SEVEN_AFTER_DAYS);
}

/** The account's switches the watch lines read (Settings, under Notifications). */
export interface DaySevenPrefs {
  /** DOL's record is checked for saved cases (`userProfiles.watchSavedCases`, absent = on). */
  watchSavedCases: boolean;
  /** A saved case's change is emailed (`emailStatusUpdates`); off, it shows in the app's notifications only. */
  statusEmails: boolean;
  /** Deadline reminders by email (`emailDeadlineReminders`). */
  deadlineReminders: boolean;
  /** The Monday summary is on AND goes every week (not only in a week something changed). */
  mondayEveryWeek: boolean;
}

/** A saved case as the email reads it: the road's fields, its name and number, and its watch switch. */
export type DaySevenCase = DigestRoadCase & {
  isSample?: boolean;
  deletedAt?: number;
  caseNumber?: string | null;
  watchEnabled?: boolean;
  employerName?: string | null;
  positionTitle?: string | null;
  beneficiaryIdentifier?: string | null;
};

export interface DaySevenDeadline {
  /** The deadline's name as the reminders print it ("PWD expiration"). */
  what: string;
  /** The case inside a sentence ("A. Person at Acme Corp"). */
  caseName: string;
  /** "Monday, January 4". */
  day: string;
  /** The case's page, "/cases/<id>". */
  href: string;
}

export type DaySevenBody =
  | { kind: "road"; title: string; step: string | null; track?: DigestRoadTrack; normal: string | null; place?: string; watch: string[]; href: string }
  | { kind: "cases"; count: number; next: DaySevenDeadline | null; watch: string[] }
  | { kind: "none" };

export interface DaySevenContent {
  side: Side;
  /** The name the greeting uses. */
  name: string;
  body: DaySevenBody;
}

/** The hint on a PERM step with no DOL case number: add it and DOL's record is checked. */
export const ADD_NUMBER_LINE = "Add its DOL case number and we'll check DOL's record for it.";

/** The steps a DOL case number belongs to: the road up to the PERM, while it's the number DOL's record knows. */
const DOL_STEPS = new Set<string>(ROAD.slice(0, ROAD.findIndex((s) => s.id === "perm") + 1).map((s) => s.id));

/** The first sentence of a planner step's own words: what happens on that step. */
function firstSentence(text: string): string {
  const first = text.split(". ")[0] ?? text;
  return first.endsWith(".") ? first : `${first}.`;
}

/**
 * What happens on the step a road is at. The planner's steps say it in their own words (PLAN_STAGES, CONSULAR_STAGE);
 * the three steps only a saved case's road has are said here. A family case waiting on the bulletin says nothing: an
 * immediate relative has no cutoff to wait for, and the road can't tell one from a preference case.
 */
const OWN_STEP_WORDS: Record<string, string> = {
  i130: "USCIS decides the family petition.",
  asylum: "The asylum office interviews you and decides the case.",
  card: "USCIS makes the card and mails it to you.",
};

function normalOn(stepId: string, caseBasis: unknown): string | null {
  if (OWN_STEP_WORDS[stepId]) return OWN_STEP_WORDS[stepId]!;
  if (stepId === "visa" && caseBasis === "family") return null;
  if (stepId === "consular") return firstSentence(CONSULAR_STAGE.detail);
  const stage = PLAN_STAGES.find((s) => s.key === stepId);
  return stage ? firstSentence(stage.detail) : null;
}

/** Whether DOL's record is checked for this case (convex/appCaseWatch.ts collectWatchableCases: the same three tests). */
function dolChecked(c: DaySevenCase, prefs: DaySevenPrefs): boolean {
  return prefs.watchSavedCases && c.watchEnabled !== false && typeof c.caseNumber === "string" && normaliseFlagCaseNumber(c.caseNumber) !== null;
}

function mondayLine(prefs: DaySevenPrefs, words: string): string[] {
  return prefs.mondayEveryWeek ? [words] : [];
}

/** The road version: the first road the person's pages show, its step, what happens on it, and what we watch. */
function roadBody(cases: readonly DaySevenCase[], prefs: DaySevenPrefs, today: string, dolLines: DolLines | null): DaySevenBody | null {
  // Green card roads only: this note says what happens on the road's step, which an H-1B's steps don't carry.
  const [road] = digestRoadsOf(cases, new Set<string>(), today, { ownH1b: false });
  if (!road) return null;
  const c = cases.find((x) => `/cases/${String(x._id)}` === road.href);
  if (!c) return null;
  const now = stepAt(caseRoadView(c));
  const place = dolPlaceLine(c, dolLines, today);
  const watch: string[] = [];
  if (dolChecked(c, prefs)) {
    watch.push(
      prefs.statusEmails
        ? "We check DOL's record for this case and email you the day its status changes."
        : "We check DOL's record for this case, and a change shows in your notifications the day we see it.",
    );
  } else if (prefs.watchSavedCases && c.watchEnabled !== false && now && DOL_STEPS.has(now.id)) {
    watch.push(ADD_NUMBER_LINE);
  }
  watch.push(...mondayLine(prefs, "Each Monday, your summary email shows where it stands."));
  return {
    kind: "road",
    title: road.title,
    step: road.step,
    ...(road.track ? { track: road.track } : {}),
    normal: now ? normalOn(now.id, c.caseBasis) : null,
    ...(place ? { place } : {}),
    watch,
    href: road.href,
  };
}

/** The soonest deadline on or after today across the live cases, by the central rules. */
function nextDeadline(cases: readonly DaySevenCase[], today: string, timezone: string | undefined, switches: EmailedDeadlineSwitches): DaySevenDeadline | null {
  let best: { date: string; type: string; form?: string; journalAd?: boolean; notice?: string; c: DaySevenCase } | null = null;
  for (const c of cases) {
    if (c.caseStatus === "closed") continue;
    // The case as stored: the central rules read its date fields by name. Its id is a plain string here and a typed
    // id there, and the rules never read it.
    // The personal document days and an N-400's first day only while their switches are on (personalDocDates.ts, naturalization.ts).
    for (const d of whileSwitchesOpen(extractReminderDeadlines(withPersonalDocDatesWhileOpen(c) as unknown as LooseDeadlineCaseData, timezone), switches)) {
      if (d.date < today) continue;
      if (!best || d.date < best.date) best = { date: d.date, type: d.type, form: d.requestForm, journalAd: d.journalAd, notice: d.requestNotice, c };
    }
  }
  if (!best) return null;
  return {
    what: deadlineRowName({ deadlineType: best.type, requestForm: best.form, journalAd: best.journalAd, requestNotice: best.notice, ownWords: switches.ownWords }),
    caseName: caseInSentence(best.c, "your case"),
    day: formatWeekdayDay(best.date) ?? best.date,
    href: `/cases/${String(best.c._id)}`,
  };
}

/** The cases version: how many, the next deadline, and what we watch. */
function casesBody(side: Side, cases: readonly DaySevenCase[], prefs: DaySevenPrefs, today: string, timezone: string | undefined, switches: EmailedDeadlineSwitches): DaySevenBody {
  const watch: string[] = [];
  const checked = cases.filter((c) => c.caseStatus !== "closed" && dolChecked(c, prefs)).length;
  if (checked > 0) {
    const which = checked === 1 ? "the case with a DOL case number" : `the ${checked} cases with a DOL case number`;
    watch.push(
      prefs.statusEmails
        ? `We check DOL's record for ${which} and email you the day ${checked === 1 ? "it" : "one"} changes.`
        : `We check DOL's record for ${which}, and a change shows in your notifications the day we see it.`,
    );
  }
  // A person's own case isn't emailed about its recruitment until that switch is on, so it gets no promise of every deadline.
  if (prefs.deadlineReminders && (side === "managing" || switches.recruitment)) watch.push("We email you before each deadline, worked out from the dates you enter.");
  watch.push(...mondayLine(prefs, "Each Monday, your summary email lists what's due and what changed."));
  return { kind: "cases", count: cases.length, next: nextDeadline(cases, today, timezone, switches), watch };
}

/**
 * The email for one account. `cases` are the account's cases as stored; deleted ones and the sample are left out
 * here, so an account holding only the sample gets the version that invites adding a case.
 */
export function daySevenContent(args: {
  side: Side;
  name: string;
  cases: readonly DaySevenCase[];
  prefs: DaySevenPrefs;
  today: string;
  timezone?: string;
  /** Whether an OPT case's days and the N-400's first day may be named to this account (switchedDeadlines.ts). */
  switches?: EmailedDeadlineSwitches;
  /** Where DOL is in its lines (dolCheck.ts), for a road waiting there; unread, the line is left out. */
  dolLines?: DolLines | null;
}): DaySevenContent | null {
  const kept = args.cases.filter((c) => c.deletedAt === undefined);
  const real = kept.filter((c) => c.isSample !== true);
  // With no case of their own (none saved, or only the onboarding sample), the short version that invites adding one.
  if (real.length === 0) return { side: args.side, name: args.name, body: { kind: "none" } };
  const road = args.side === "waiting" ? roadBody(real, args.prefs, args.today, args.dolLines ?? null) : null;
  return {
    side: args.side,
    name: args.name,
    body: road ?? casesBody(args.side, real, args.prefs, args.today, args.timezone, args.switches ?? { n400: false, opt: false, recruitment: false, ownWords: false }),
  };
}

/**
 * Which note the words are for: the day-7 note, or the check-in about every 60 days after it (convex/lib/checkIn.ts,
 * convex/checkInEmail.ts). One builder and one card for both; the subject's first words, the lead, the question and
 * the footer say which.
 */
export type NoteOccasion = "daySeven" | "checkIn";

/** The subject, in a few plain words for each version. */
export function daySevenSubject(c: DaySevenContent, occasion: NoteOccasion = "daySeven"): string {
  const lead = occasion === "checkIn" ? "Checking in" : "A week in";
  switch (c.body.kind) {
    case "road":
      return `${lead}: ${c.body.title.startsWith("Your green card") ? "where your green card stands" : "where your case stands"}`;
    case "cases":
      return `${lead}: ${c.side === "waiting" ? "where your case stands" : "your cases and what's next"}`;
    case "none":
      return `${lead}: how's PERM Tracker working for you?`;
  }
}

/** The one question every version ends with, answered by reply. */
export const DAY_SEVEN_QUESTION = "How is PERM Tracker working for you so far, and what would you like it to do?";

/** The check-in's question: what's working, and what the person would change. */
export const CHECK_IN_QUESTION = "What's working for you in PERM Tracker, and what would you change?";

/** The question a note ends with. */
export function noteQuestion(occasion: NoteOccasion): string {
  return occasion === "checkIn" ? CHECK_IN_QUESTION : DAY_SEVEN_QUESTION;
}
