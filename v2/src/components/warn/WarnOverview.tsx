"use client";

import { IntentLink } from "@/components/ui/intent-link";
import { Fragment, useMemo } from "react";

import { ChartTips } from "@/components/data/ChartTips";
import { MonthFrameBoxes, useMonthFrame } from "@/components/data/MonthFrame";
import { searchRows } from "@/lib/search/rowsHref";
import { formatInt } from "@/lib/format";
import { unpackGroups, type PackedGroups } from "@/lib/warnPack";
import { entityHref } from "@/lib/entityPayload";
import { monthSpanWords } from "@/lib/timeFrame";
import { warnStateName } from "@/lib/warnStates";
import { cn } from "@/lib/utils";

/**
 * The notices matched to a sponsor, drawn two ways before the table: by the
 * state that published them, and by the sponsors whose notices named the
 * most employees. The page had opened on three counts and a 491-row table.
 *
 * NOT BY MONTH. The states publish different windows (New York's list is the
 * current year, Pennsylvania's starts in 2023, Texas's portal reaches back to
 * 2019), so a month-by-month chart climbs where coverage begins and reads as a
 * wave of layoffs that isn't one. Each state's bar says the dates its notices
 * span instead. The states whose sponsors' notices named the most employees
 * are drawn, and the rest are counted in one line, so the chart stays a chart
 * with forty-one states read.
 *
 * Employees are as each state printed them; a notice that printed none adds
 * to the counts and nothing to the employees.
 *
 * The reader can narrow both drawings to a span of months. Months, not days:
 * two states print only the month of a notice.
 *
 * Both drawings cover every matched notice: the database counts them by
 * month, state and sponsor, and those counts are what the page carries.
 */

const SPONSORS_DRAWN = 16;
/** On a phone the sponsors stop here: the table below has every one. */
const PHONE_SPONSORS = 8;
const STATES_DRAWN = 12;

const monthShort = (d: string) =>
  new Date(`${d.slice(0, 7)}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });

/** How long a state's notices span, from its first notice's month to its last, then the two months. */
function spanWords(first: string, last: string): string {
  const [a, b] = [first, last].map((m) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)));
  const months = b! - a! + 1;
  const long = months < 24 ? `${months} ${months === 1 ? "month" : "months"}` : `${Math.round(months / 12)} years`;
  return `${long}: ${monthShort(first)} to ${monthShort(last)}`;
}

export function WarnOverview({ groups, tableHoldsAll, thisMonth, search = false }: { groups: PackedGroups; tableHoldsAll: boolean; thisMonth: string; search?: boolean }) {
  const all = useMemo(() => unpackGroups(groups), [groups]);
  const first = groups.months[0] ?? thisMonth;
  const { pick, span, set } = useMonthFrame(first, thisMonth);
  if (all.length === 0) return null;
  const rows = span ? all.filter((g) => g.month >= span.from && g.month <= span.to) : all;
  const notices = rows.reduce((n, g) => n + g.notices, 0);
  const employees = rows.reduce((n, g) => n + g.employees, 0);
  const count = `${formatInt(notices)} ${notices === 1 ? "notice" : "notices"} from sponsors`;
  const answer = !span
    ? `${count} held, naming ${formatInt(employees)} employees.`
    : notices === 0
      ? `No sponsor's notice held is dated ${monthSpanWords(span)}.`
      : `${count} dated ${monthSpanWords(span)}, naming ${formatInt(employees)} employees.`;
  const byState = new Map<string, { notices: number; employees: number; first: string; last: string }>();
  for (const g of rows) {
    const b = byState.get(g.state) ?? { notices: 0, employees: 0, first: g.month, last: g.month };
    b.notices += g.notices;
    b.employees += g.employees;
    if (g.month < b.first) b.first = g.month;
    if (g.month > b.last) b.last = g.month;
    byState.set(g.state, b);
  }
  const ranked = [...byState].sort((a, b) => b[1].employees - a[1].employees);
  const states = ranked.slice(0, STATES_DRAWN);
  const rest = ranked.slice(STATES_DRAWN);
  const restNotices = rest.reduce((n, [, b]) => n + b.notices, 0);
  const maxState = Math.max(1, ...states.map(([, b]) => b.employees));

  const bySponsor = new Map<string, { slug: string; name: string; notices: number; employees: number }>();
  for (const g of rows) {
    const s = bySponsor.get(g.slug) ?? { slug: g.slug, name: g.company, notices: 0, employees: 0 };
    s.notices += g.notices;
    s.employees += g.employees;
    bySponsor.set(g.slug, s);
  }
  const top = [...bySponsor.values()].sort((a, b) => b.employees - a.employees || b.notices - a.notices).slice(0, SPONSORS_DRAWN);
  const maxTop = Math.max(1, ...top.map((s) => s.employees));

  return (
    <section aria-labelledby="warn-overview" className="mt-10 grid grid-cols-1 gap-6 [&>*]:min-w-0 lg:grid-cols-2">
      <h2 id="warn-overview" className="sr-only">
        The notices, by state and by sponsor
      </h2>{" "}
      <div className="lg:col-span-2">
        <MonthFrameBoxes pick={pick} set={set} first={first} newest={thisMonth} usual="Every notice held" label="Pick the months of the notices" />{" "}
        <p aria-live="polite" className="mt-3 max-w-3xl text-lg leading-relaxed">
          {answer}
        </p>
      </div>{" "}
      <figure className="m-0 bg-tint p-5 sm:p-6 border-2 shadow-hard border-border">
        <figcaption>
          <span className="block font-heading text-xl font-bold">
            {states[0]
              ? `${warnStateName(states[0][0])} names the most employees, ${formatInt(states[0][1].employees)}`
              : "By the state that published them"}
          </span>{" "}
          <span className="mt-1 block text-sm text-muted-foreground">
            By the state that published each notice. States publish different windows, so a longer bar can be a longer
            window: each says how long its notices span.
          </span>
        </figcaption>{" "}
        <ChartTips label="Employees named in sponsors' layoff notices, by state" className="mt-5">
          <ol className="space-y-3">
            {states.map(([st, b]) => (
              <Fragment key={st}>
                <li
                  data-href={
                    search
                      ? searchRows("warn-notices", { state: st, matched: "1", ...(span ? { notice_date: `${span.from}..${span.to}` } : {}) })
                      : undefined
                  }
                  data-open={`${warnStateName(st)} notices`}
                  data-tip={`${warnStateName(st)}\n${formatInt(b.notices)} ${b.notices === 1 ? "notice" : "notices"}\n${formatInt(b.employees)} employees\n${monthShort(b.first)} to ${monthShort(b.last)}`}
                  className="grid grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)_4.5rem] items-center gap-3 [&>*]:min-w-0"
                >
                  <span className="text-sm">
                    <span className="block font-bold">{warnStateName(st)}</span>{" "}
                    <span className="block text-muted-foreground">{spanWords(b.first, b.last)}</span>
                  </span>{" "}
                  <span aria-hidden="true" className="block h-5">
                    <span
                      className="block h-full border-input bg-data-warn-ink border"
                      style={{ width: `${Math.max(3, (b.employees / maxState) * 100)}%` }}
                    />
                  </span>{" "}
                  <span className="text-right text-sm font-bold tabular-nums">{formatInt(b.employees)}</span>
                </li>{" "}
              </Fragment>
            ))}
          </ol>
        </ChartTips>{" "}
        {rest.length > 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">
            {formatInt(rest.length)} more {rest.length === 1 ? "state" : "states"} hold {formatInt(restNotices)}{" "}
            {restNotices === 1 ? "notice" : "notices"} from sponsors.{tableHoldsAll ? " Filter the table by state to see them." : null}
          </p>
        ) : null}
      </figure>{" "}
      <figure className="m-0 bg-tint p-5 sm:p-6 border-2 shadow-hard border-border">
        <figcaption>
          <span className="block font-heading text-xl font-bold">The sponsors whose notices named the most</span>{" "}
          <span className="mt-1 block text-sm text-muted-foreground">{span ? `Notices dated ${monthSpanWords(span)}` : "Every notice held"}, each sponsor by its own page.</span>
        </figcaption>{" "}
        <ChartTips label="Sponsors by employees named in their layoff notices" className="mt-5">
          <ol className="space-y-0 sm:space-y-2">
            {top.map((s, i) => (
              <Fragment key={s.slug}>
                <li
                  data-tip={`${s.name}\n${formatInt(s.notices)} ${s.notices === 1 ? "notice" : "notices"}\n${formatInt(s.employees)} employees`}
                  className={cn("grid grid-cols-[minmax(0,11rem)_minmax(0,1fr)_4.5rem] sm:grid-cols-[minmax(0,16rem)_minmax(0,1fr)_4.5rem] items-center gap-3 [&>*]:min-w-0", i >= PHONE_SPONSORS && "max-sm:hidden")}
                >
                  <IntentLink
                    href={entityHref("employer", s.slug)}
                    className="link block break-words py-3 text-sm leading-5 sm:py-0"
                  >
                    {s.name}
                  </IntentLink>{" "}
                  <span aria-hidden="true" className="block h-5">
                    <span
                      className="block h-full border-input bg-data-warn-ink border"
                      style={{ width: `${Math.max(3, (s.employees / maxTop) * 100)}%` }}
                    />
                  </span>{" "}
                  <span className="text-right text-sm font-bold tabular-nums">{formatInt(s.employees)}</span>
                </li>{" "}
              </Fragment>
            ))}
          </ol>
        </ChartTips>
      </figure>
    </section>
  );
}
