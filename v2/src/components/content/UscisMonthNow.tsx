import { Fragment } from "react";

import { KeepWhole } from "@/components/ui/keep-whole";
import { ScrollBox } from "@/components/ui/scroll-box";
import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { getUscisMonthly } from "@/lib/db/uscisMonthly";
import { searchRows } from "@/lib/search/rowsHref";
import { searchOn } from "@/lib/search/switch";
import { formatInt, formatShare } from "@/lib/format";
import { uscisMonthRows, uscisMonthTrend, type UscisMonthRow, type UscisMonthTrend } from "@/lib/uscisMonthRows";
import type { MonthlyPoint } from "@/lib/uscisMonthly";
import { MONTH_NAMES } from "@convex/lib/months";

/**
 * One part of a monthly USCIS write-up, every figure read from USCIS's monthly report to Congress
 * (perm_docs['uscis_monthly_forms']), so the post types no number. USCIS revises past months, so a post reads its
 * month as the report holds it now, and says so.
 *
 *   <UscisMonthNow month="2026-10" part="headline" />
 *   <UscisMonthNow month="2026-10" part="table" />
 *   <UscisMonthNow month="2026-10" part="trend" />   the I-485s filed and approved, the 13 months ending at this one
 */

const monthWords = (m: string) => `${MONTH_NAMES[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`;
const count = (n: number | null) => (n === null ? "Not given" : formatInt(n));

/** "12% more than", "the same as": a count against the same month a year before. */
function yearWords(now: number | null, then: number | null): string | null {
  if (now === null || then === null || then === 0) return null;
  const pct = Math.round((Math.abs(now - then) / then) * 100);
  if (pct === 0) return "the same as a year before";
  return `${pct}% ${now > then ? "more" : "fewer"} than a year before`;
}

const LEAD_FORMS = ["I-485, employment-based", "I-765", "N-400", "I-130"];

function Headline({ rows, month }: { rows: UscisMonthRow[]; month: string }) {
  const lead = LEAD_FORMS.flatMap((n) => rows.find((r) => r.name === n) ?? []);
  return (
    <ul>
      {lead.map((r) => {
        const decided = yearWords(r.decided, r.decidedYearAgo);
        const waiting = yearWords(r.pending, r.pendingYearAgo);
        return (
          <Fragment key={r.name}>
            <li>
              <KeepWhole>
                {`${r.name}: USCIS decided ${count(r.decided)} in ${monthWords(month)}` +
                  (decided ? `, ${decided}` : "") +
                  (r.deniedShare !== null ? `, and denied ${formatShare(r.deniedShare)} of them` : "") +
                  `. ${count(r.pending)} were waiting at the month's end` +
                  (waiting ? `, ${waiting}` : "") +
                  "."}
              </KeepWhole>{" "}
            </li>
          </Fragment>
        );
      })}
    </ul>
  );
}

function Table({ rows, month }: { rows: UscisMonthRow[]; month: string }) {
  return (
    <ScrollBox cue label={`Every form USCIS reported for ${monthWords(month)}`} className="not-prose my-6 border-t-2 border-[var(--object-border)]">
      <table className="w-full min-w-[800px] border-collapse text-left text-base">
        <caption className="sr-only">{`Each form's receipts, decisions, denials and cases waiting in ${monthWords(month)}, from USCIS's monthly report to Congress`}</caption>
        <thead className="dark border-b border-black bg-[#141414] text-foreground">
          <tr>
            <th scope="col" className="px-3 py-3 text-sm font-bold">Form{" "}</th>
            <th scope="col" className="px-3 py-3 text-right text-sm font-bold">Received{" "}</th>
            <th scope="col" className="px-3 py-3 text-right text-sm font-bold">Decided{" "}</th>
            <th scope="col" className="px-3 py-3 text-right text-sm font-bold">Approved{" "}</th>
            <th scope="col" className="px-3 py-3 text-right text-sm font-bold">Denied of decided{" "}</th>
            <th scope="col" className="px-3 py-3 text-right text-sm font-bold">Waiting at month&apos;s end{" "}</th>
            <th scope="col" className="px-3 py-3 text-right text-sm font-bold">Waiting a year before{" "}</th>
          </tr>
        </thead>
        <tbody className="bg-card">
          {rows.map((r) => (
            <tr key={r.name} className="border-t-2 border-border/30">
              <th scope="row" className="px-3 py-3 font-semibold">
                <KeepWhole>{r.name}</KeepWhole>{" "}
              </th>
              <td className="px-3 py-3 text-right tabular-nums">{count(r.received)}{" "}</td>
              <td className="px-3 py-3 text-right tabular-nums">{count(r.decided)}{" "}</td>
              <td className="px-3 py-3 text-right tabular-nums">{count(r.approved)}{" "}</td>
              <td className="px-3 py-3 text-right tabular-nums">{r.deniedShare === null ? "Not given" : formatShare(r.deniedShare)}{" "}</td>
              <td className="px-3 py-3 text-right font-bold tabular-nums">{count(r.pending)}{" "}</td>
              <td className="px-3 py-3 text-right tabular-nums">{count(r.pendingYearAgo)}{" "}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollBox>
  );
}

const monthShort = (m: string) => `${MONTH_NAMES[Number(m.slice(5)) - 1]!.slice(0, 3)} ${m.slice(0, 4)}`;

/** "nearly the same as the month before", "92% more than the month before". */
function monthWordsAgainst(now: number | null, before: number | null): string | null {
  if (now === null || before === null || before === 0) return null;
  const pct = Math.round((Math.abs(now - before) / before) * 100);
  if (pct <= 1) return "about the same as the month before";
  return `${pct}% ${now > before ? "more" : "fewer"} than the month before`;
}

function TrendChart({ trend, field, title, basis }: { trend: UscisMonthTrend; field: "received" | "approved"; title: string; basis: string }) {
  const search = searchOn();
  const last = trend.months.length - 1;
  const what = `${trend.nouns} ${field === "received" ? "filed" : "approved"}`;
  const valueOf = (p: MonthlyPoint | null) => p?.[field] ?? null;
  const columns: Column[] = trend.months.map(({ month, point }, i) => {
    const value = valueOf(point);
    return {
      key: month,
      label: monthWords(month),
      value: value ?? 0,
      gap: value === null,
      now: i === last,
      // The month's own line of the report, which holds the count the column draws.
      href: search && value !== null ? searchRows("uscis-monthly-forms", { form: "I-485", basis, month }) : undefined,
      tip: `${monthWords(month)}\n${value === null ? "USCIS lists no report for this month" : `${formatInt(value)} ${what}`}`,
    };
  });
  const words = monthWordsAgainst(valueOf(trend.now), valueOf(trend.before));
  return (
    <div className="flex min-w-0 flex-col">
      <p className="text-base font-bold">{title}</p>{" "}
      <p className="mt-1 text-base">
        <span className="font-mono text-2xl font-bold tabular-nums">{count(valueOf(trend.now))}</span>{" "}
        {words ? <span className="text-muted-foreground">{words}</span> : null}{" "}
      </p>
      {/* Two charts side by side share a baseline, however many lines the figure above each one takes. */}
      <div className="mt-auto">
        <ColumnChart
          columns={columns}
          tone={field === "received" ? "blue" : "green"}
          label={`${what} each month, ${monthWords(trend.months[0]!.month)} to ${monthWords(trend.months[last]!.month)}`}
          first={monthShort(trend.months[0]!.month)}
          last={monthShort(trend.months[last]!.month)}
          unit={what}
          gapKey="USCIS lists no report for this month"
          className="mt-3"
        />
      </div>{" "}
    </div>
  );
}

const TREND_BASES = [
  { basis: "Employment", heading: "Employment-based green card applications" },
  { basis: "Family", heading: "Family-based green card applications" },
];

function Trend({ trends, month }: { trends: { basis: string; heading: string; trend: UscisMonthTrend }[]; month: string }) {
  return (
    <div className="not-prose my-6 grid gap-8">
      {trends.map(({ basis, heading, trend }) => (
        <Fragment key={heading}>
          <section aria-label={heading} className="border-t-2 border-[var(--object-border)] pt-4">
            <p className="font-heading text-lg font-bold">{heading}{" "}</p>
            {trend.mostReceivedSince ? (
              <p className="mt-1 text-base">
                <KeepWhole>{`${monthWords(month)} brought the most new ones of any month USCIS has listed since ${monthWords(trend.mostReceivedSince)}.`}</KeepWhole>{" "}
              </p>
            ) : null}
            {/* Filed beside approved at every width: the pair is read together. */}
            <div className="mt-4 grid grid-cols-2 gap-3 sm:gap-8">
              <TrendChart trend={trend} basis={basis} field="received" title="Filed" />
              <TrendChart trend={trend} basis={basis} field="approved" title="Approved" />
            </div>
          </section>{" "}
        </Fragment>
      ))}
    </div>
  );
}

export async function UscisMonthNow({ month, part }: { month: string; part: "headline" | "table" | "trend" }) {
  const doc = await getUscisMonthly();
  const rows = uscisMonthRows(doc, month);
  if (rows.length === 0) return <p>{`USCIS's report for ${monthWords(month)} isn't loaded yet.`}</p>;
  if (part === "trend") {
    const trends = TREND_BASES.flatMap(({ basis, heading }) => {
      const trend = uscisMonthTrend(doc, month, basis);
      return trend ? [{ basis, heading, trend }] : [];
    });
    return trends.length > 0 ? <Trend trends={trends} month={month} /> : null;
  }
  return part === "headline" ? <Headline rows={rows} month={month} /> : <Table rows={rows} month={month} />;
}
