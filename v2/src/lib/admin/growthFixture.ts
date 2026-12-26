/**
 * A made-up `Growth` for looking at the Analytics tab: 400 days that rise slowly, with the same figures each run.
 * Nothing in it is a real count.
 */
import type { AlertKind, Growth, GrowthDay, JoinWeek, VisitFrom } from "@convex/lib/growthShape";
import { addDaysToISO } from "@convex/lib/dateValidation";
import { mondayOf } from "./growth";

/** 3:30 PM Eastern on Friday, December 25 2026. */
const NOW = Date.parse("2026-12-25T20:30:00Z");
const TODAY = "2026-12-25";
const HOURS_SO_FAR = 16;
const KINDS: AlertKind[] = ["case", "receipt", "employer", "bulletin", "queue", "month", "telegram", "news"];
const FROMS: VisitFrom[] = ["google", "direct", "ai", "social", "search", "other"];

export function growthFixture(length = 400): Growth {
  let seed = 7;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const spread = (total: number, hours: number) => {
    const byHour = Array<number>(24).fill(0);
    for (let i = 0; i < total; i++) byHour[Math.floor(random() * hours)]! += 1;
    return byHour;
  };

  const days: GrowthDay[] = [];
  let accounts = 0;
  for (let i = 0; i < length; i++) {
    const day = addDaysToISO(TODAY, i - length + 1);
    const today = day === TODAY;
    const hours = today ? HOURS_SO_FAR : 24;
    const rise = 0.4 + (i / length) * 1.6;
    const part = today ? 0.65 : 1;
    const count = (base: number) => Math.round(base * rise * part * (0.6 + random() * 0.8));
    const practice = count(2);
    const waiting = count(9);
    const other = count(1);
    const unsaid = count(1);
    const all = practice + waiting + other + unsaid;
    accounts += all;
    const cases = count(11);
    const byKind: Partial<Record<AlertKind, number>> = {};
    let alerts = 0;
    for (const [k, kind] of KINDS.entries()) {
      const n = count(8 / (k + 1));
      if (n > 0) byKind[kind] = n;
      alerts += n;
    }
    const visitors = count(1600);
    // The older days have no visit counts, as before counting began.
    const visits =
      i < length - 200
        ? null
        : {
            views: visitors * 5,
            people: visitors,
            lookups: count(420),
            receiptLookups: count(130),
            googleClicks: i > length - 4 ? null : count(380),
            googleShown: i > length - 4 ? null : count(9000),
            from: Object.fromEntries(FROMS.map((f, k) => [f, Math.round((visitors * [0.42, 0.3, 0.08, 0.07, 0.05, 0.08][k]!))])),
          };
    days.push({
      day,
      accounts: { all, practice, waiting, other, unsaid, byHour: spread(all, hours) },
      cases: { all: cases, people: Math.round(cases * 0.7), byHour: spread(cases, hours) },
      alerts: { all: alerts, asked: Math.round(alerts * 1.4), stopped: count(1), byKind, byHour: spread(alerts, hours) },
      visits,
      people: { active7: Math.round(accounts * 0.18), active30: Math.round(accounts * 0.4), quiet30: Math.round(accounts * 0.6), total: accounts },
    });
  }

  const weeks: JoinWeek[] = Array.from({ length: 10 }, (_, i) => {
    const week = addDaysToISO(mondayOf(TODAY), (i - 9) * 7);
    const age = (9 - i) * 7;
    const joined = 40 + Math.round(random() * 60);
    return {
      week,
      joined,
      practice: Math.round(joined * 0.15),
      back1: age >= 7 ? Math.round(joined * 0.42) : null,
      back7: age >= 14 ? Math.round(joined * 0.24) : null,
      back30: age >= 35 ? Math.round(joined * 0.12) : null,
      withCase: Math.round(joined * 0.55),
    };
  });
  return { now: NOW, days, weeks };
}
