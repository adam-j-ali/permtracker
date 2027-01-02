import "server-only";

import { cache } from "react";

import { easternDay, MS_PER_DAY } from "@convex/lib/time";
import { EVERY_FORM, formDaysOf, formMonthsOf, type FormDays, type FormDecisions } from "@/lib/decisionsOverTime";
import { ListCache } from "@/lib/lists/listCache";
import { DECISION_DAYS, DECISION_GROUPS, isDecisionMove, openingDay, type DecisionRow } from "@/lib/uscisDecisions";
import type { BlockFigures } from "@/lib/uscisSample";
import type { DecisionLettersDoc } from "@/lib/decisionLetters";
import type { FiledMonthsDoc } from "@/lib/filedMonths";
import type { FormPaceDoc } from "@/lib/formPace";
import type { WeekdaysDoc } from "@/lib/uscisWeekdays";
import type { MonthLinesDoc } from "@/lib/monthLines";
import type { OpenOddsDoc } from "@/lib/openOdds";
import { monthShown, settledThrough, type MonthSoFarDoc } from "@/lib/uscisMonthPace";
import type { DailyMovesDoc } from "@/lib/uscisMoves";
import type { TwoWeeksDoc } from "@/lib/uscisWeeks";
import type { WeeklyWaitsDoc } from "@/lib/weeklyWaits";

import { one, rows } from "./client";
import { getUscisMonthly } from "./uscisMonthly";
import { getBlockReceivedSpans } from "./uscisSample";

/**
 * The reads behind /uscis-decisions: the days decisions fall on, and one day's decisions, from the sample's moves
 * (uscis_sample_events, written by scripts/ingest_uscis_sample.py, indexed by decided day and group). A decision's day is
 * the one USCIS's own notice gives ("On December 4, 2026, we approved ..."), or the day the sample saw the move when the
 * notice has none (decided_on): the sample checks a case about every two days, so the day it sees a move trails the
 * decision, and a day's count grows for about two days after it. A move whose notice hasn't been read yet has no
 * decided_on and counts on no day: counted on the day it was seen, 10,027 approvals stood on Dec 24 2026, a day off, of
 * which USCIS had dated 57 (both reads timed on the live database Dec 7 2026: a day 0.03 s, the days 0.23 s). A day's rows are read
 * once and kept in this copy of the site for half an hour, so paging and filtering cost no more reads. Joining each
 * move to its case for the receipt month took 15 s for one day on the live database (Dec 7 2026); the month comes from
 * the block's received days instead (getDecisionSpans), kept in the copy too.
 */

/** Days read: past the seven a page lists, so the day it opens on is among them however far behind the checks run. */
const DAYS_READ = 14;

const KEPT: { clear(): void }[] = [];
function kept<V>(ttlMs: number, max: number): ListCache<V> {
  const cache = new ListCache<V>(ttlMs, max);
  KEPT.push(cache);
  return cache;
}

/**
 * Forget every figure this copy holds, so the pages a load has just expired are drawn from what it wrote. Without it a
 * page redrawn in the next half hour takes the old document from memory and then keeps it for a day (Dec 24 2026).
 */
export const forgetDecisions = (): void => KEPT.forEach((cache) => cache.clear());

/*
 * The page is rendered per request, and crawlers walk every filter, order and page address it links (Dec 14 2026:
 * 209,578 requests in 38 hours, a fifth of the site's app time). Read per request, the days list (60 ms alone on the
 * live database, Dec 15 2026, and many times that under load) and the blocks' received days ran once for every
 * visit on the copy's two main-database readers, and the employer pages' reads queued behind them past their 20 s
 * deadline (from Dec 13 to 15 the days list and a day's rows held a reader longest before those queues, 38% of it).
 * So each is read once per copy per window and shared, concurrent visits included. The days list is keyed by its first
 * day (Eastern), so a new day lists as soon as the day turns; the day's own rows keep every listed day, so a walk
 * across the days reads each one once. An empty answer is never kept: the next visit reads again.
 */
const DAY_LIST = kept<string[]>(10 * 60_000, 2);

export const getDecisionDays = cache(async (): Promise<string[]> => {
  // Each of the last 22 calendar days asked of the index once. Grouping every event of three weeks read 650,000 rows for the same seven days, and ran past the 20-second
  // deadline 12 times on Dec 21 2026.
  const listed = Array.from({ length: 22 }, (_, i) => easternDay(Date.now() - i * MS_PER_DAY));
  const since = listed[listed.length - 1]!;
  const days = await DAY_LIST.get(since, async () => {
    const got = await rows<{ d: string }>(
      `WITH days(d) AS (VALUES ${listed.map(() => "(?)").join(", ")})
       SELECT d FROM days
        WHERE EXISTS (SELECT 1 FROM uscis_sample_events WHERE decided_on = days.d)
        ORDER BY d DESC LIMIT ?`,
      [...listed, DAYS_READ],
    );
    return got.map((r) => String(r.d));
  });
  if (days.length === 0) DAY_LIST.delete(since);
  return days;
});

const SPANS = kept<Record<string, BlockFigures>>(30 * 60_000, 1);

/** Each block's received days for the month filter and order, read once per copy per half hour. */
export async function getDecisionSpans(): Promise<Record<string, BlockFigures>> {
  const spans = await SPANS.get("spans", () => getBlockReceivedSpans());
  if (Object.keys(spans).length === 0) SPANS.delete("spans");
  return spans;
}

// Every listed day, and one more for a shared link to an older day.
const DAYS = kept<DecisionRow[]>(30 * 60_000, DECISION_DAYS + 1);

const WEEKDAYS = kept<WeekdaysDoc | null>(30 * 60_000, 1);

/** Decisions by weekday, counted by the nightly history load; null before the first. */
export async function getWeekdays(): Promise<WeekdaysDoc | null> {
  const got = await WEEKDAYS.get("weekdays", async () => {
    const row = await one<{ json: string }>("SELECT json FROM perm_docs WHERE key = 'uscis_sample_weekdays'");
    return row ? (JSON.parse(String(row.json)) as WeekdaysDoc) : null;
  });
  if (!got) WEEKDAYS.delete("weekdays");
  return got;
}

const TWO_WEEKS = kept<TwoWeeksDoc | null>(30 * 60_000, 1);

/** This week's approvals against last week's, counted by the nightly history load; null before the first. */
export async function getTwoWeeks(): Promise<TwoWeeksDoc | null> {
  const got = await TWO_WEEKS.get("weeks", async () => {
    const row = await one<{ json: string }>("SELECT json FROM perm_docs WHERE key = 'uscis_sample_two_weeks'");
    return row ? (JSON.parse(String(row.json)) as TwoWeeksDoc) : null;
  });
  if (!got) TWO_WEEKS.delete("weeks");
  return got;
}

const WEEKLY_WAITS = kept<WeeklyWaitsDoc | null>(30 * 60_000, 1);

/** How long each week's approvals had waited, by form, counted by the nightly history load; null before the first. */
export async function getWeeklyWaits(): Promise<WeeklyWaitsDoc | null> {
  const got = await WEEKLY_WAITS.get("waits", async () => {
    const row = await one<{ json: string }>("SELECT json FROM perm_docs WHERE key = 'uscis_weekly_waits'");
    return row ? (JSON.parse(String(row.json)) as WeeklyWaitsDoc) : null;
  });
  if (!got) WEEKLY_WAITS.delete("waits");
  return got;
}

const FORM_PACE = kept<FormPaceDoc | null>(30 * 60_000, 1);

/** The forms USCIS has stopped, slowed or started approving again, by the nightly history load; null before the first. */
export async function getFormPace(): Promise<FormPaceDoc | null> {
  const got = await FORM_PACE.get("pace", async () => {
    const row = await one<{ json: string }>("SELECT json FROM perm_docs WHERE key = 'uscis_form_pace'");
    return row ? (JSON.parse(String(row.json)) as FormPaceDoc) : null;
  });
  if (!got) FORM_PACE.delete("pace");
  return got;
}

const OPEN_ODDS = kept<OpenOddsDoc | null>(30 * 60_000, 1);

/** Who was approved out of the cases still waiting, by the month they were filed, counted nightly; null before the first. */
export async function getOpenOdds(): Promise<OpenOddsDoc | null> {
  const got = await OPEN_ODDS.get("odds", async () => {
    const row = await one<{ json: string }>("SELECT json FROM perm_docs WHERE key = 'uscis_open_odds'");
    return row ? (JSON.parse(String(row.json)) as OpenOddsDoc) : null;
  });
  if (!got) OPEN_ODDS.delete("odds");
  return got;
}

const FILED_MONTHS = kept<FiledMonthsDoc | null>(30 * 60_000, 1);

/** What became of each month's I-130s and I-129Fs, by the nightly history load; null before the first. */
export async function getFiledMonths(): Promise<FiledMonthsDoc | null> {
  const got = await FILED_MONTHS.get("filed", async () => {
    const row = await one<{ json: string }>("SELECT json FROM perm_docs WHERE key = 'uscis_filed_months'");
    return row ? (JSON.parse(String(row.json)) as FiledMonthsDoc) : null;
  });
  if (!got) FILED_MONTHS.delete("filed");
  return got;
}

const MONTH_LINES = kept<MonthLinesDoc | null>(30 * 60_000, 1);

/** How each filing month empties out week by week, by the nightly history load; null before the first. */
export async function getMonthLines(): Promise<MonthLinesDoc | null> {
  const got = await MONTH_LINES.get("lines", async () => {
    const row = await one<{ json: string }>("SELECT json FROM perm_docs WHERE key = 'uscis_month_lines'");
    return row ? (JSON.parse(String(row.json)) as MonthLinesDoc) : null;
  });
  if (!got) MONTH_LINES.delete("lines");
  return got;
}

const LETTERS = kept<DecisionLettersDoc | null>(30 * 60_000, 1);

/** Each form's decisions by the letters on the receipt, counted by the nightly history load; null before the first. */
export async function getDecisionLetters(): Promise<DecisionLettersDoc | null> {
  const got = await LETTERS.get("letters", async () => {
    const row = await one<{ json: string }>("SELECT json FROM perm_docs WHERE key = 'uscis_decision_letters'");
    return row ? (JSON.parse(String(row.json)) as DecisionLettersDoc) : null;
  });
  if (!got) LETTERS.delete("letters");
  return got;
}

const DAILY_MOVES = kept<DailyMovesDoc | null>(30 * 60_000, 1);

/** What USCIS did each day by kind of change, counted by the nightly history load; null before the first. */
export async function getDailyMoves(): Promise<DailyMovesDoc | null> {
  const got = await DAILY_MOVES.get("moves", async () => {
    const row = await one<{ json: string }>("SELECT json FROM perm_docs WHERE key = 'uscis_sample_daily_moves'");
    return row ? (JSON.parse(String(row.json)) as DailyMovesDoc) : null;
  });
  if (!got) DAILY_MOVES.delete("moves");
  return got;
}

const MONTH_SO_FAR = kept<MonthSoFarDoc | null>(30 * 60_000, 1);

/** The month's approvals by day and by filing month (the month before's in its first days: monthShown), counted by the
    nightly history load; null before the first. */
export async function getMonthSoFar(): Promise<MonthSoFarDoc | null> {
  const got = await MONTH_SO_FAR.get("month", async () => {
    const row = await one<{ json: string }>("SELECT json FROM perm_docs WHERE key = 'uscis_sample_month_so_far'");
    return monthShown(row ? (JSON.parse(String(row.json)) as MonthSoFarDoc) : null);
  });
  if (!got) MONTH_SO_FAR.delete("month");
  return got;
}

// Each form's own document (scripts/ingest_uscis_sample.py write_decision_days), written with the month so far.
const DAYS_KEY = "uscis_decision_days:";
const FORM_DAYS = kept<FormDays | null>(30 * 60_000, 24);
const FORM_NAMES = kept<string[]>(30 * 60_000, 1);

/** One form's approvals and denials by the day, and USCIS's own by the month; throws when either can't be read. */
export async function getFormDecisions(form: string): Promise<FormDecisions> {
  const [days, monthly] = await Promise.all([
    FORM_DAYS.get(form, async () => {
      const row = await one<{ json: string }>("SELECT json FROM perm_docs WHERE key = ?", [`${DAYS_KEY}${form}`]);
      return formDaysOf(row ? String(row.json) : null);
    }),
    getUscisMonthly(),
  ]);
  if (!days) FORM_DAYS.delete(form);
  return { form, days, official: formMonthsOf(monthly, form) };
}

/**
 * The one day a page or a message quotes when nobody picked one: the newest working day whose decisions have all
 * turned up, the day /uscis-decisions opens on. Null while no day is known to be whole: a day still filling reads as a
 * slow one.
 */
export async function getWholeDecisionDay(): Promise<string | null> {
  const [days, all] = await Promise.all([getDecisionDays(), getFormDecisions(EVERY_FORM)]);
  const whole = all.days ? settledThrough(all.days) : null;
  return whole && days.some((d) => d <= whole) ? openingDay(days, whole) : null;
}

/** Every form with a daily count, A to Z, from the documents' own names. */
export async function getDecisionForms(): Promise<string[]> {
  const got = await FORM_NAMES.get("forms", async () =>
    (await rows<{ key: string }>("SELECT key FROM perm_docs WHERE key >= ? AND key < ?", [DAYS_KEY, "uscis_decision_days;"]))
      .map((r) => String(r.key).slice(DAYS_KEY.length))
      .filter((f) => f !== EVERY_FORM)
      .sort((a, b) => a.localeCompare(b, "en-US", { numeric: true })),
  );
  if (got.length === 0) FORM_NAMES.delete("forms");
  return got;
}

export function getDayDecisions(day: string): Promise<DecisionRow[]> {
  const marks = DECISION_GROUPS.map(() => "?").join(", ");
  return DAYS.get(day, async () =>
    (
      await rows<{ receipt: string; from_grp: string | null; grp: string; status: string; form: string | null }>(
        `SELECT receipt, from_grp, to_grp AS grp, to_status AS status, form FROM uscis_sample_events WHERE decided_on = ? AND to_grp IN (${marks})`,
        [day, ...DECISION_GROUPS],
      )
    )
      .filter((r) => isDecisionMove(r.from_grp ? String(r.from_grp) : null, String(r.grp)))
      .map((r) => ({ receipt: String(r.receipt), grp: String(r.grp), status: String(r.status), form: r.form ? String(r.form) : null })),
  );
}
