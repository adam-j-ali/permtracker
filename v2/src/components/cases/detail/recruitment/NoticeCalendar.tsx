import { format, parseISO } from "date-fns";

import { getFederalHolidays, isBusinessDay } from "@/lib/perm";

import { fmtISOShort } from "../case-detail-utils";
import { andWords } from "@convex/lib/format";

/**
 * The months a Notice of Filing is up in, with the days that count toward its business days marked. Each day that
 * doesn't says why under a pointer, and the line below names the weekends and holidays for everyone else.
 */
export function NoticeCalendar({ start, end }: { start: string; end: string }) {
  const startD = parseISO(start);
  const endD = parseISO(end);
  const startMonth = new Date(startD.getFullYear(), startD.getMonth(), 1);
  const endMonth = new Date(endD.getFullYear(), endD.getMonth(), 1);
  const months: Date[] = [];
  const cur = new Date(startMonth);
  while (cur <= endMonth) {
    months.push(new Date(cur));
    cur.setMonth(cur.getMonth() + 1);
  }
  const HDRS = ["M","T","W","T","F","S","S"];

  // Build holiday lookup for all months in range
  const holidaysByYear = new Map<number, Map<string, string>>();
  for (const m of months) {
    const yr = m.getFullYear();
    if (!holidaysByYear.has(yr)) {
      const hols = getFederalHolidays(yr);
      holidaysByYear.set(yr, new Map(hols.map(h => [h.date, h.name])));
    }
  }

  function getDayInfo(d: Date): { cls: string; tooltip?: string } {
    const dateStr = format(d, "yyyy-MM-dd");
    const dayOfWeek = d.getDay();
    const isWknd = dayOfWeek === 0 || dayOfWeek === 6;
    const inRange = d >= startD && d <= endD;
    const bizDay = isBusinessDay(dateStr);
    const holName = holidaysByYear.get(d.getFullYear())?.get(dateStr);
    const dayName = dayOfWeek === 0 ? "Sunday" : dayOfWeek === 6 ? "Saturday" : "";

    // Business day within posting range — posted
    if (inRange && bizDay) {
      return { cls: "nof-day posted", tooltip: `Posted, ${format(d, "MMM d")}` };
    }

    // Weekend (may also be a holiday — combine both reasons)
    if (isWknd) {
      const reasons = [dayName];
      if (holName) reasons.push(holName);
      return { cls: "nof-day weekend", tooltip: reasons.join(", ") };
    }

    // Weekday holiday: not a business day, so it's greyed like a weekend, in the posting period or out of it.
    if (holName) {
      return {
        cls: "nof-day weekend",
        tooltip: `${holName} (Holiday)`,
      };
    }

    // Outside posting period
    if (!inRange) {
      return { cls: "nof-day outside", tooltip: "Outside posting period" };
    }

    return { cls: "nof-day" };
  }

  // The weekday holidays inside the posting. The line under the calendar names them and the weekends, because a day's
  // own reason shows only under a pointer.
  const skipped = [...holidaysByYear.values()]
    .flatMap((year) => [...year])
    .filter(([day]) => day >= start && day <= end && ![0, 6].includes(parseISO(day).getDay()) && !isBusinessDay(day))
    .sort(([a], [b]) => a.localeCompare(b));

  return (
    <>
    <div className="nof-months">
      {months.map((m) => {
        const yr = m.getFullYear();
        const mo = m.getMonth();
        const daysInMonth = new Date(yr, mo + 1, 0).getDate();
        const firstDow = (new Date(yr, mo, 1).getDay() + 6) % 7; // Monday=0
        const label = format(m, "MMM yyyy");
        return (
          <div key={label}>
            <div className="nof-month-label">{label}</div>
            <div className="nof-calendar">
              {HDRS.map((h, i) => <div key={i} className="nof-hdr">{h}</div>)}
              {Array.from({ length: firstDow }, (_, i) => <div key={`e${i}`} className="nof-day empty">&nbsp;</div>)}
              {Array.from({ length: daysInMonth }, (_, i) => {
                const day = new Date(yr, mo, i + 1);
                const info = getDayInfo(day);
                return (
                  <div
                    key={i + 1}
                    className={info.cls}
                    {...(info.tooltip ? { "data-tooltip": info.tooltip } : {})}
                  >
                    {i + 1}
                    {info.tooltip ? <span className="sr-only">, {info.tooltip}</span> : null}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>{" "}
    <p className="mt-3 text-center text-sm text-muted-foreground">
      {skipped.length > 0
        ? `Weekends don't count, and neither ${skipped.length === 1 ? "does" : "do"} ${andWords(skipped.map(([day, name]) => `${name} (${fmtISOShort(day)})`))}.`
        : "Weekends don't count."}
    </p>
    </>
  );
}
