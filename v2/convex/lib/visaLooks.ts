/**
 * What a person kept of their looks at State's visa status page (convex/visaStatus.ts keeps it, one row per case):
 * how a new look joins the ones before it, what deleting the extension's looks leaves, and when to remind them to
 * look again. What each status means is visaStatus.ts. Pure, so it's tested without Convex.
 *
 * WHAT'S KEPT. The status as one of ours (visaStatus.ts `VISA_STATUSES`), State's own "case created" and "last
 * updated" days, the day it was looked at and how it came in. Never the passport number, a name, the case number typed
 * on State's page or the message under the status.
 *
 * NOTHING HERE OR ANYWHERE ELSE ASKS STATE FOR A STATUS. The person looks, then picks the status on their case, or lets
 * the extension read the result page in front of them.
 *
 * BEHIND A SWITCH. Convex's `VISA_STATUS_OPEN` must be "on", and stays off until the Privacy Policy's line on it is live.
 */
import { v } from "convex/values";

import { isCalendarDay } from "./perm/validators/dates";
import { daysBetween } from "./time";
import { LOOK_AGAIN_DAYS, VISA_STATUSES, visaStatus, visaStatusWords, type VisaKind, type VisaStatusKey } from "./visaStatus";

export function visaStatusOpen(): boolean {
  return process.env.VISA_STATUS_OPEN === "on";
}

/** The reminder to look again, by the name the daily reminder run keeps it under. */
export const VISA_LOOK_REMINDER_TYPE = "visa_status_look";
export const VISA_LOOK_REMINDER_LABEL = "Look at your visa status again";
export const VISA_LOOK_REMINDER_NOTE =
  "It's been a week or more since the last look on this case. Check State's status page, then save what it says here.";

/** Built from VISA_STATUSES, so a status added there is one edit. */
export const visaStatusKeyValidator = v.union(...VISA_STATUSES.map((s) => v.literal(s.key)));
export const visaKindValidator = v.union(v.literal("iv"), v.literal("niv"));

/**
 * What the extension tells us when State's page isn't what it reads: a status with no name here, or a result with no
 * status where it used to be. Only that it happened, counted by Eastern day (the `authOutcomes` counter) for the morning
 * report: none of the page's words, and no case.
 */
export const VISA_PAGE_NOTES = ["unknown-status", "layout"] as const;
export type VisaPageNote = (typeof VISA_PAGE_NOTES)[number];
export const VISA_NOTE_KINDS = { "unknown-status": "visaUnknownStatus", layout: "visaLayout" } as const satisfies Record<VisaPageNote, string>;
/** One account's notes that count in a day. */
export const VISA_NOTES_A_DAY = 3;

/** How a look came in: picked on the case, or read by the extension from the page the person was looking at. */
export const visaLookSource = v.union(v.literal("typed"), v.literal("extension"));
export type VisaLookSource = "typed" | "extension";

/** One look: the status, State's "last updated" day when known, the Eastern day it was looked at, and how it came in. */
export const visaLookValidator = v.object({
  status: visaStatusKeyValidator,
  statedOn: v.optional(v.string()),
  checkedOn: v.string(),
  source: visaLookSource,
});
export interface VisaLook {
  status: VisaStatusKey;
  statedOn?: string;
  checkedOn: string;
  source: VisaLookSource;
}

/** What the row says now, worked out from its looks. */
export interface VisaLooks {
  status: VisaStatusKey;
  statedOn?: string;
  /** The last day anyone looked, whether or not anything had changed. */
  checkedOn: string;
  /** The day a look first showed the status it has now. */
  changedOn: string;
  source: VisaLookSource;
  /** Oldest first: one line each time the status or State's day changed. */
  history: VisaLook[];
}

/** The most lines one case keeps, the newest. */
export const MAX_LOOKS = 40;
/** State's page has had these statuses for years; a day before this is a typing slip. */
const OLDEST_DAY = "2000-01-01";

const realDay = (d: string, latest: string) => isCalendarDay(d) && d >= OLDEST_DAY && d <= latest;

/**
 * Why a look can't be kept, or null. `today` is the Eastern day; State's day may be a day ahead of it abroad. A status
 * picked by hand has to be one State shows for that kind of visa; what the extension read is what State's page showed.
 */
export function lookRefusal(look: { status: string; kind: VisaKind; source: VisaLookSource; statedOn?: string; createdOn?: string; checkedOn: string }, today: string, tomorrow: string): string | null {
  if (!visaStatus(look.status) || (look.source === "typed" && !visaStatusWords(look.status, look.kind))) return "Pick one of the statuses State's page shows.";
  if (!realDay(look.checkedOn, today)) return "The day you looked can't be after today.";
  if (look.statedOn !== undefined && !realDay(look.statedOn, tomorrow)) return "The day State last updated it can't be after today.";
  if (look.createdOn !== undefined && !realDay(look.createdOn, tomorrow)) return "The day State created the case can't be after today.";
  return null;
}

const sameAnswer = (a: VisaLook, b: VisaLook) => a.status === b.status && a.statedOn === b.statedOn;

/** The row a list of looks makes, or null for none. `lastLook` keeps the newest day looked at when no line was added for it. */
function rowOf(history: readonly VisaLook[], lastLook: string): VisaLooks | null {
  const now = history[history.length - 1];
  if (!now) return null;
  let first = history.length - 1;
  while (first > 0 && history[first - 1]!.status === now.status) first--;
  return {
    status: now.status,
    ...(now.statedOn ? { statedOn: now.statedOn } : {}),
    checkedOn: lastLook > now.checkedOn ? lastLook : now.checkedOn,
    changedOn: history[first]!.checkedOn,
    source: now.source,
    history: [...history],
  };
}

/**
 * One more look. The same answer again only moves the day it was last looked at. A status picked again the same day
 * replaces the one picked before it: the person is putting a slip right. A look from before the newest one takes its
 * place in the history and leaves what the case says now alone.
 */
export function withLook(kept: Pick<VisaLooks, "history" | "checkedOn"> | null, look: VisaLook): VisaLooks {
  const history = [...(kept?.history ?? [])];
  const last = history[history.length - 1];
  if (last && last.source === "typed" && look.source === "typed" && last.checkedOn === look.checkedOn && !sameAnswer(last, look)) {
    history.pop();
  }
  let at = history.length;
  while (at > 0 && history[at - 1]!.checkedOn > look.checkedOn) at--;
  const before = history[at - 1];
  // A look that leaves State's day out says nothing about it, so it's the same answer as the one before.
  const same = before !== undefined && before.status === look.status && (look.statedOn === undefined || before.statedOn === look.statedOn);
  if (!same) {
    const after = history[at];
    if (after && sameAnswer(after, look)) history[at] = { ...after, checkedOn: look.checkedOn };
    else history.splice(at, 0, look);
  }
  const lastLook = kept && kept.checkedOn > look.checkedOn ? kept.checkedOn : look.checkedOn;
  return rowOf(history.slice(-MAX_LOOKS), lastLook)!;
}

/** The looks without the extension's, for "Turn off and delete what it saved": null when none are left. */
export function withoutExtensionLooks(history: readonly VisaLook[]): VisaLooks | null {
  const typed = history.filter((l) => l.source === "typed");
  const joined = typed.filter((l, i) => i === 0 || !sameAnswer(typed[i - 1]!, l));
  return rowOf(joined, "");
}

/** The reminders end this many days after the last look. The Privacy Policy's line says "up to six months". */
export const LOOK_REMINDERS_END_DAYS = 180;

/**
 * Whether today is a day to remind the person to look again: every LOOK_AGAIN_DAYS days after their last look, while
 * the status can still change and until LOOK_REMINDERS_END_DAYS have passed. A new look starts the week, and the six
 * months, over.
 */
export function lookAgainDue(row: { status: string; checkedOn: string }, today: string): boolean {
  const days = unseenFor(row, today);
  return days !== null && days < LOOK_REMINDERS_END_DAYS && days % LOOK_AGAIN_DAYS === 0;
}

/** The days since the last look, once a status that can still change has gone LOOK_AGAIN_DAYS without one; else null. */
export function unseenFor(row: { status: string; checkedOn: string }, today: string): number | null {
  const days = daysBetween(row.checkedOn, today);
  return days >= LOOK_AGAIN_DAYS && visaStatus(row.status)?.final === false ? days : null;
}

/** The status in State's words. */
export const visaStatusLabel = (key: string): string => visaStatus(key)?.label ?? key;

/** An NVC case number as cases hold it: capitals, no spaces or marks. */
export const tightNumber = (s: string | undefined): string => (s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
