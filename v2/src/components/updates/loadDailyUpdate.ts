import "server-only";

import type { DailyUpdateViewProps } from "@/components/updates/DailyUpdateView";
import { dayCases, daysBefore, lettersIn, summariseDay } from "@/lib/dailyUpdate";
import { isIsoDate } from "@/lib/dateCoverage";
import { getActivitySeries } from "@/lib/db/activity";
import { getChangeCalendar, getChangeDay, getPermDayMoves } from "@/lib/db/changes";
import { getCheckTimes } from "@/lib/db/sweepCoverage";
import { getWageDeterminations } from "@/lib/db/wageDeterminations";
import { dolDayOf } from "@/lib/dolDay";
import { federalHolidayName } from "@/lib/perm";
import { isDolWorkday, sameWeekdaysBefore, usualFor } from "@/lib/pulseStats";
import { softFail } from "@/lib/softRead";
import { wageDayWhole } from "@/lib/sweepSchedule";

/**
 * Everything the daily page shows for one DOL day, read once on the server.
 *
 * WHICH DAY THE INDEX LEADS WITH. DOL's last working day our record holds a PERM move for. A weekend or a federal
 * holiday after it is named above the figures and linked, never led with: on Veterans Day 2026 the newest day on
 * record held 25 withdrawals and no decision by DOL, and a page that opened on it would have read as "DOL
 * certified nothing".
 *
 * WHAT A FAILED READ DOES. The calendar and the day's list throw, so the page keeps its last good render. The
 * daily series, the check's stamp and the wage determinations are read softly: without them the page loses the
 * comparison with a usual day, the earlier days, the "last check" line or the wage line, and says nothing false.
 */

export type DailyLoad =
  | { kind: "day"; props: DailyUpdateViewProps }
  /** Before the first day our own record covers. */
  | { kind: "outside"; since: string | null };

const nextOf = (day: string) => new Date(Date.parse(`${day}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** The letters DOL sent on an ordinary one of these days: their mean, or null with none to compare. */
async function usualLettersOn(days: readonly string[]): Promise<number | null> {
  if (days.length === 0) return null;
  const counts = await Promise.all(days.map(async (d) => lettersIn((await getPermDayMoves(d)) ?? [])));
  return Math.round(counts.reduce((a, n) => a + n, 0) / counts.length);
}

export async function loadDailyUpdate(asked: string | null): Promise<DailyLoad | null> {
  const now = Date.now();
  const today = dolDayOf(now);
  const [calendar, seriesAll, checks] = await Promise.all([
    getChangeCalendar(),
    getActivitySeries().catch(softFail("perm-updates.series", [])),
    getCheckTimes(),
  ]);
  const withPerm = calendar.days.filter((d) => d.byProgram.perm > 0).map((d) => d.date).sort((a, b) => b.localeCompare(a));
  const since = calendar.observedSince;

  let day: string;
  const closedAfter: { date: string; name: string }[] = [];
  if (asked === null) {
    const lead = withPerm.find((d) => isDolWorkday(d)) ?? withPerm[0];
    if (!lead) return null;
    day = lead;
    // Every closed day between the lead and today, today included: a holiday is said even before a check has run.
    for (let d = nextOf(lead); d <= today; d = nextOf(d)) {
      const name = federalHolidayName(d);
      if (name) closedAfter.push({ date: d, name });
    }
  } else {
    // A day that hasn't come is no page; a day before our record is one that says where the record starts.
    // An impossible day (2026-11-54, Nov 25 2026) is no page, never a thrown RangeError.
    if (!isIsoDate(asked) || asked > today) return null;
    if (since !== null && asked < since) return { kind: "outside", since };
    day = asked;
  }

  const final = day < today;
  const [feed, wageCount, usualLetters] = await Promise.all([
    // The page counts and lists PERM and wage requests alone.
    getChangeDay(day, undefined, ["perm", "pwd"]),
    // The line under the figures. A failed read leaves the line off; it never reads as no wage determinations.
    getWageDeterminations(day).catch(softFail("perm-updates.wageDeterminations", null)),
    // Only a finished day is set against a usual one. A failed read leaves the comparison off.
    final ? usualLettersOn(sameWeekdaysBefore(withPerm, day)).catch(softFail("perm-updates.usualLetters", null)) : null,
  ]);
  const changes = feed?.changes ?? [];
  const perm = summariseDay(day, changes, "perm");
  const wage = summariseDay(day, changes, "pwd");
  const series = seriesAll.find((s) => s.source === "sweep-observed")?.days ?? [];
  const usual = (key: "certified" | "denied" | "withdrawn") => (final ? (usualFor(series, day, key)?.usual ?? null) : null);

  return {
    kind: "day",
    props: {
      day,
      perm,
      wage,
      wageCount,
      wageWhole: wageDayWhole(day, now),
      cases: dayCases(changes, "perm"),
      final,
      checkedAt: checks?.newest ?? null,
      now,
      usual: { certified: usual("certified"), denied: usual("denied"), withdrawn: usual("withdrawn"), asked: usualLetters },
      earlier: daysBefore(series, day, 10),
      nextDay: [...withPerm].reverse().find((d) => d > day) ?? null,
      closedAfter,
      // The feed lists PERM first, so its rows are whole unless the day's PERM and wage moves pass the feed's cap.
      capped: feed !== null && (feed.byProgram.perm > perm.total || feed.byProgram.pwd > wage.total),
    },
  };
}
