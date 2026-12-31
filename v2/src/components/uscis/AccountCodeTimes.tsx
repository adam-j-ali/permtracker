import { FoldedFigures } from "@/components/ui/phone-table";
import { KeepWhole } from "@/components/ui/keep-whole";
import { PagedTable } from "@/components/ui/paged-table";
import { getAccountCodeTimes } from "@/lib/db/reportedSummary";
import { ACCOUNT_CODE_INFO } from "@/lib/uscis/accountCodes";
import { formatInt } from "@convex/lib/format";
import { longDate } from "@convex/lib/months";
import { SECTION_TITLE } from "@/lib/pageTitle";

/** The most codes the table lists: the ones most people saw. */
const SHOWN = 15;

/**
 * When people saw each code in their USCIS account, from the timelines they shared and the sheets' FTA1 days: how many, how many lately, and
 * the typical day after the form's filing (scripts/lib_reported_summary.py works every figure out; this only shows
 * them). Nothing until the hourly build has made them.
 */
export async function AccountCodeTimes() {
  const view = await getAccountCodeTimes();
  if (!view || view.codes.length === 0) return null;
  const short = new Map(ACCOUNT_CODE_INFO.map((c) => [c.code, c.short]));
  const rows = view.codes.slice(0, SHOWN);
  return (
    <section id="code-times" className="mt-12 max-w-4xl scroll-mt-28" aria-labelledby="code-times-h">
      <h2 id="code-times-h" className={SECTION_TITLE}>
        When people saw each code
      </h2>{" "}
      <p className="mt-2 max-w-2xl text-base leading-relaxed text-soft">
        From the timelines people shared here and the FTA1 days people posted publicly, each person counted once per
        code, as of {longDate(view.asOf)}. A code
        shows once {view.floor} people saw it, and days from the form&apos;s filing once {view.floor} dated both.
      </p>{" "}
      <PagedTable
        label="When people saw each code"
        className="mt-5"
        tableClassName="w-full sm:min-w-[36rem] border-collapse text-left text-base"
        headClassName="border-b-2 border-foreground"
        noun="codes"
        columns={[
          { label: "Code", className: "py-2 pr-4 font-semibold", keys: rows.map((r) => r.code) },
          { label: "Form", className: "py-2 pr-4 font-semibold", keys: rows.map((r) => r.form), fold: true },
          { label: "People", className: "py-2 pr-4 text-right font-semibold", keys: rows.map((r) => r.people), descending: true },
          { label: "Last 30 days", className: "py-2 pr-4 text-right font-semibold", keys: rows.map((r) => r.last30), descending: true, fold: true },
          { label: "Typical day after filing", className: "py-2 font-semibold", keys: rows.map((r) => r.median), descending: true },
        ]}
        rows={rows.map((r) => (
              <tr key={`${r.form}-${r.code}`} className="border-b border-border align-top">
                <td className="py-2 pr-4">
                  <span className="font-mono font-semibold">{r.code}</span>{" "}
                  {short.get(r.code) ? <span className="block text-sm text-soft">{short.get(r.code)}</span> : null}{" "}
                  <FoldedFigures
                    wrap
                    items={[
                      { key: "form", label: "Form", value: r.form },
                      { key: "last30", label: "Last 30 days", value: r.last30 !== null ? formatInt(r.last30) : `Under ${view.floor}` },
                    ]}
                  />
                </td>
                <td className="py-2 pr-4 max-sm:hidden">
                  <KeepWhole>{r.form}</KeepWhole>{" "}
                </td>
                <td className="py-2 pr-4 text-right font-mono tabular-nums">{formatInt(r.people)}{" "}</td>
                <td className="py-2 pr-4 text-right font-mono tabular-nums max-sm:hidden">{r.last30 !== null ? formatInt(r.last30) : `Under ${view.floor}`}{" "}</td>
                <td className="py-2 font-mono tabular-nums">
                  {r.median !== null
                    ? `Day ${formatInt(r.median)}${r.p25 !== null && r.p75 !== null && r.p25 !== r.p75 ? `, half between ${formatInt(r.p25)} and ${formatInt(r.p75)}` : ""}`
                    : `Fewer than ${view.floor} dated`}{" "}
                </td>
              </tr>
            ))}
      />
    </section>
  );
}
