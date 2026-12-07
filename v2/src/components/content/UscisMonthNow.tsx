import { Fragment } from "react";

import { KeepWhole } from "@/components/ui/keep-whole";
import { ScrollBox } from "@/components/ui/scroll-box";
import { getUscisMonthly } from "@/lib/db/uscisMonthly";
import { formatInt, formatShare } from "@/lib/format";
import { uscisMonthRows, type UscisMonthRow } from "@/lib/uscisMonthRows";
import { MONTH_NAMES } from "@convex/lib/months";

/**
 * One part of a monthly USCIS write-up, every figure read from USCIS's monthly report to Congress
 * (perm_docs['uscis_monthly_forms']), so the post types no number. USCIS revises past months, so a post reads its
 * month as the report holds it now, and says so.
 *
 *   <UscisMonthNow month="2026-10" part="headline" />
 *   <UscisMonthNow month="2026-10" part="table" />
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
    <ScrollBox label={`Every form USCIS reported for ${monthWords(month)}`} className="not-prose my-6 border-t-2 border-[var(--object-border)]">
      <table className="w-full min-w-[720px] border-collapse text-left text-base">
        <caption className="sr-only">{`Each form's receipts, decisions, denials and cases waiting in ${monthWords(month)}, from USCIS's monthly report to Congress`}</caption>
        <thead className="dark border-b border-black bg-[#141414] text-foreground">
          <tr>
            <th scope="col" className="px-3 py-3 text-sm font-bold">Form{" "}</th>
            <th scope="col" className="px-3 py-3 text-right text-sm font-bold">Received{" "}</th>
            <th scope="col" className="px-3 py-3 text-right text-sm font-bold">Decided{" "}</th>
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

export async function UscisMonthNow({ month, part }: { month: string; part: "headline" | "table" }) {
  const doc = await getUscisMonthly();
  const rows = uscisMonthRows(doc, month);
  if (rows.length === 0) return <p>{`USCIS's report for ${monthWords(month)} isn't loaded yet.`}</p>;
  return part === "headline" ? <Headline rows={rows} month={month} /> : <Table rows={rows} month={month} />;
}
