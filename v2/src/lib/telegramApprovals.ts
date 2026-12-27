/**
 * The Telegram bot's /approvals (and the same question typed out): how many of a form's cases USCIS approved, and the
 * months they were filed, from the documents /uscis-decisions/<form> prints, in its own sentences, with the page.
 *
 *  - The month now: the month so far and whose turn it is (src/lib/uscisMonthPace.ts), for the forms with a page.
 *  - Any other month or range, and any other form: our count and USCIS's monthly report, never added together
 *    (src/lib/decisionsOverTime.ts), as "approvals over any time" shows them.
 *
 * Plain module: the unit project tests it.
 */
import { formatInt, formatShareOf } from "@convex/lib/format";
import { isMonthForm, MONTH_FORMS } from "@convex/lib/monthAlerts";
import { HELD_COUNTED_CASES as COUNTED_CASES } from "@convex/lib/heldMailWords";
import { longDate, monthYear } from "@convex/lib/months";
import type { ApprovalsAsk } from "@convex/lib/telegramApprovals";
import type { LookupFound } from "@convex/lib/telegramLookup";
import { daySpan, decisionsOver, EVERY_FORM, monthlyWords, startsLaterSentence, type FormDecisions } from "@/lib/decisionsOverTime";
import { monthSpanWords, parseTimeFrame, timeFrameDays, timeFrameWords, type TimeFrame } from "@/lib/timeFrame";
import { decidingLine, filedRecord, isFiledForm, monthLines, newestWaitLine, type FiledMonthsDoc, type FiledRecord } from "@/lib/filedMonths";
import { finishedMoves, movesByKind, type DailyMovesDoc } from "@/lib/uscisMoves";
import type { SampleMonthsDoc } from "@/lib/uscisSample";
import { paceOf, paceSentence as stopSentence, paceTitle, type FormPaceDoc } from "@/lib/formPace";
import { newestWithheld, waitSentence, waitsOf, weekBeforeSentence, weekWait, type WeeklyWaitsDoc } from "@/lib/weeklyWaits";
import { addDaysToISO } from "@convex/lib/dateValidation";
import { monthPace, paceSentence, settledThrough, turnSentence, whoseTurn, WHOSE_TURN_ID, type MonthSoFarDoc, type WhoseTurn } from "@/lib/uscisMonthPace";

/** How many of the busiest filing months a message names; the page draws them all. */
const BUSIEST = 3;

export interface ApprovalsRead {
  /** Throws when it can't be read; null before the first load. */
  month: () => Promise<MonthSoFarDoc | null>;
  decisions: (form: string) => Promise<FormDecisions>;
  /** How long each week's approvals had waited; null when it can't be read, and the answer goes without it. */
  waits: () => Promise<WeeklyWaitsDoc | null>;
  /** The forms USCIS has stopped, slowed or started on again; null when it can't be read, and the answer goes without it. */
  pace: () => Promise<FormPaceDoc | null>;
  /** What became of each month's I-130s and I-129Fs; null when it can't be read, and the answer goes without it. */
  filed: () => Promise<{ doc: FiledMonthsDoc | null; sample: SampleMonthsDoc | null }>;
  /** What USCIS did each day, by kind; null when it can't be read, and the answer goes without it. */
  moves: () => Promise<DailyMovesDoc | null>;
  today: string;
}

/** The finished days an answer about now covers: a week, so its weekend and its busy days are both in it. */
const NOW_DAYS = 7;

/** What USCIS did by kind over the time asked, or the newest finished week; a question on filing months goes without. */
async function movesLines(read: ApprovalsRead, ask: ApprovalsAsk, pick: TimeFrame | null): Promise<string[]> {
  if (ask.byFiling) return [];
  const doc = await read.moves();
  if (!doc) return [];
  const form = ask.form === EVERY_FORM ? null : ask.form;
  const newest = settledThrough(doc);
  const days = finishedMoves(doc, form, pick ? timeFrameDays(pick, read.today, doc.from) : { from: addDaysToISO(newest, 1 - NOW_DAYS), to: newest });
  return days ? [movesByKind(days, form)] : [];
}

/** The note at the top of the form's page, first in an answer about now. */
async function paceLines(read: ApprovalsRead, form: string): Promise<string[]> {
  const pace = paceOf(await read.pace(), form, read.today);
  return pace ? [`${paceTitle(form, pace)}. ${stopSentence(form, pace)}`] : [];
}

/** What happened to the month asked about, or which months are being approved, for the forms that have the record. */
function filedLines(r: FiledRecord, filed: ApprovalsAsk["filed"]): string[] {
  const one = filed && filed.from === filed.to ? r.months.find((m) => m.month === filed.from) : undefined;
  // One line for the month: Convex refuses an answer over its line limit (LINES_MAX), and every part can be there at once.
  return one ? [monthLines(r, one).join(" ")] : [decidingLine(r), newestWaitLine(r)].filter((line) => line !== null);
}

/** The newest week's wait beside the week before's, for the forms that have one. */
function waitLines(doc: WeeklyWaitsDoc | null, form: string): string[] {
  const w = waitsOf(doc, form);
  if (!w) return [];
  const got = weekWait(w, null);
  return [[waitSentence(w, got.week), weekBeforeSentence(w, got), newestWithheld(w)].filter(Boolean).join(" ")];
}

const nameOf = (form: string) => (form === EVERY_FORM ? "USCIS" : form);

function list(parts: string[]): string {
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : (parts[0] ?? "");
}

function busiestSentence(t: WhoseTurn): string {
  const top = [...t.months].sort((a, b) => b.approved - a.approved).slice(0, BUSIEST);
  return `The most were filed in ${list(top.map((m) => `${monthYear(m.month)} (${m.share})`))}.`;
}

/** How many of the month's approvals were filed in the months asked about. */
function filedSentence(doc: MonthSoFarDoc, form: string, filed: NonNullable<ApprovalsAsk["filed"]>, counted: number, them = "them"): string {
  const n = Object.entries(doc.forms[form]?.filed ?? {}).reduce((sum, [m, k]) => (m >= filed.from && m <= filed.to ? sum + Number(k) : sum), 0);
  const when = monthSpanWords(filed);
  if (n === 0) return `None of the ones we counted were filed ${when}.`;
  return `At least ${formatInt(n)} of ${them} (${formatShareOf(n, counted)}) ${n === 1 ? "was" : "were"} filed ${when}.`;
}

function monthAnswer(form: string, doc: MonthSoFarDoc, filed: ApprovalsAsk["filed"], waited: string[]): LookupFound | null {
  const pace = monthPace(doc, form);
  if (!pace) return null;
  const turn = whoseTurn(doc, form);
  return {
    found: true,
    title: `${form} approvals in ${monthYear(pace.month)}`,
    lines: [
      paceSentence(pace, longDate(pace.to) ?? pace.to),
      ...(turn ? [...(filed ? [filedSentence(doc, form, filed, turn.counted)] : []), busiestSentence(turn), turnSentence(turn)] : []),
      ...waited,
      `From ${COUNTED_CASES}. The newest days are still filling.`,
    ],
    link: turn
      ? { label: `Every filing month of the ${form}`, path: `/uscis-decisions/${form.toLowerCase()}#${WHOSE_TURN_ID}` }
      : { label: `${form} approvals this month`, path: `/uscis-decisions/${form.toLowerCase()}` },
  };
}

/** The count over a time, from each source that covers any of it. */
function overLines(held: FormDecisions, pick: TimeFrame): string[] {
  const got = decisionsOver(held, pick);
  const lines: string[] = [];
  if (got?.daily) {
    const { approved, denied, filling } = got.daily;
    lines.push(
      `We counted ${formatInt(approved)} approved and ${formatInt(denied)} denied ${daySpan(got.daily)}, among ${COUNTED_CASES}.${filling ? " The newest days are still filling." : ""}`,
    );
  }
  if (got?.monthly) {
    const { when, missing } = monthlyWords(got.monthly);
    lines.push(
      `USCIS's own report has ${formatInt(got.monthly.approved)} approved and ${formatInt(got.monthly.denied)} denied ${when}, paper cases included.${missing ? ` ${missing}` : ""}`,
    );
  }
  if (lines.length === 0) lines.push(`No count covers ${held.form === EVERY_FORM ? "decisions" : `${held.form} decisions`} ${timeFrameWords(pick)}.`);
  if (got?.daily && got.monthly) lines.push("These count different cases, so don't add them together.");
  if (got?.startsLater && held.days) lines.push(startsLaterSentence(held.form, held.days.from));
  return lines;
}

export async function approvalsAnswer(ask: ApprovalsAsk, read: ApprovalsRead): Promise<LookupFound> {
  const { form } = ask;
  const ours = isMonthForm(form);
  const pick = parseTimeFrame(ask.time);
  const doc = ours && (!pick || ask.byFiling) ? await read.month() : null;
  // The month's document is written every night: none at all is a failed read, never an empty month.
  if (ours && !pick && !doc) throw new Error("the month so far isn't there to read");
  const got = isFiledForm(form) && !pick ? await read.filed() : null;
  const record = got && filedRecord(got.doc, got.sample, form);
  if (ours && !pick) {
    const now = monthAnswer(form, doc!, ask.filed, [...(record ? filedLines(record, ask.filed) : []), ...waitLines(await read.waits(), form), ...(await movesLines(read, ask, null))]);
    if (now) return { ...now, lines: [...(await paceLines(read, form)), ...now.lines] };
  }
  // The I-129F has no month page: its record is the answer, on its processing time page.
  if (record && !ours) {
    return {
      found: true,
      title: `${form} approvals`,
      lines: [...(await paceLines(read, form)), ...filedLines(record, ask.filed), ...(await movesLines(read, ask, null)), "From our large sample of USCIS receipts, paper filings only."],
      link: { label: `Every filing month of the ${form}`, path: `/uscis-processing-times/${form.toLowerCase()}#your-month` },
    };
  }

  const held = await read.decisions(form);
  const over = pick ?? (held.days && !ours ? ({ kind: "month", month: held.days.to.slice(0, 7) } as const) : ({ kind: "last", months: 1 } as const));
  const link = ours
    ? { label: `${form} approvals over any time`, path: `/uscis-decisions/${form.toLowerCase()}#any-time` }
    : { label: "Every form's approvals, over any time", path: "/uscis-decisions#any-time" };
  if (!held.days && !held.official) {
    return { found: true, title: `${nameOf(form)} approvals`, lines: [`We don't have a count of ${nameOf(form)} decisions${pick ? " for that time" : ""} yet.`], link: { ...link, path: link.path.replace("#any-time", "") } };
  }
  const lines = overLines(held, over);
  if (!pick) lines.push(...waitLines(await read.waits(), form));
  lines.push(...(await movesLines(read, ask, pick)));
  if (!pick) lines.unshift(...(await paceLines(read, form)));
  if (ours && !pick) lines.unshift("The month has just begun, so there are too few approvals to count yet.");
  if (ask.byFiling) {
    const turn = pick ? whoseTurn(doc, form) : null;
    if (turn && doc) {
      lines.push(`We split approvals by filing month for ${monthYear(doc.month)} only. ${ask.filed ? filedSentence(doc, form, ask.filed, turn.counted, "that month's approvals") : `Half of that month's were filed in ${monthYear(turn.half)} or later.`}`);
    } else if (!ours) {
      lines.push(`We split approvals by filing month for the ${list([...MONTH_FORMS])}.`);
    }
  }
  return { found: true, title: `${nameOf(form)} approvals ${timeFrameWords(over)}`, lines, link };
}
