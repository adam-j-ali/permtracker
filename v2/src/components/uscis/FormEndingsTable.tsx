import Link from "next/link";

import { keepWhole, KeepWhole } from "@/components/ui/keep-whole";
import { I130CategoryNote } from "@/components/uscis/I130Categories";
import { FoldedFigures } from "@/components/ui/phone-table";
import { ScrollBox } from "@/components/ui/scroll-box";
import { SectionFold } from "@/components/ui/section-fold";
import { formatAsOf } from "@/lib/dolFormat";
import { formatInt } from "@/lib/format";
import { formEndings, OTHER_FORMS } from "@/lib/uscis/formEndings";
import type { SampleMonthsDoc } from "@/lib/uscisSample";
import { withIoeNumbers } from "@convex/lib/receiptWords";

const HEADS = ["Approved", "Denied", "Withdrawn or closed", "Still open", "Cases checked"] as const;
// A phone keeps approved and still open as columns; the rest print under the form's name.
const PHONE_FOLDED = new Set<string>(["Denied", "Withdrawn or closed", "Cases checked"]);

/** How the cases our sample holds have ended, form by form, as counts with the day they're from. */
export function FormEndingsTable({ doc }: { doc: SampleMonthsDoc }) {
  const { rows, without } = formEndings(doc);
  if (!rows.length) return null;
  return (
    <section id="how-cases-ended" className="mt-10 max-sm:mt-0 scroll-mt-24" aria-labelledby="how-cases-ended-h">
      <SectionFold headingId="how-cases-ended-h" title={"How each form\u2019s cases have ended"} foldOnWide line={`Approved, denied and still open for ${rows.length} forms, as of ${formatAsOf(doc.as_of)}.`}>
      <p className="mt-2 max-w-2xl text-base leading-relaxed text-soft">
        <KeepWhole>
          {`The ${withIoeNumbers("cases")} our sample has checked, each at its newest status, as of ${formatAsOf(doc.as_of)}. These are counts, not approval rates: we check some filing months far more fully than others.`}
        </KeepWhole>
      </p>{" "}
      <ScrollBox label="How each form's cases have ended" className="mt-4">
        <table className="w-full border-2 border-border bg-card text-left text-sm">
          <thead>
            <tr className="border-b-2 border-border">
              <th scope="col" className="p-2 font-bold">Form{" "}</th>
              {HEADS.map((h) => (
                <th key={h} scope="col" className={`p-2 text-right font-bold ${PHONE_FOLDED.has(h) ? "max-sm:hidden" : ""}`}>{h}{" "}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.form} className="border-t border-border/40 max-sm:[&>td]:align-top">
                <th scope="row" className="p-2 font-bold max-sm:align-top min-[360px]:max-sm:w-3/5">
                  {r.form === OTHER_FORMS ? r.form : keepWhole(r.form)}{" "}
                  <FoldedFigures across
                    wrap
                    items={[
                      { key: "denied", label: "Denied", value: formatInt(r.denied) },
                      { key: "other", label: "Withdrawn or closed", value: formatInt(r.other) },
                      { key: "counted", label: "Cases checked", value: formatInt(r.counted) },
                    ]}
                  />
                </th>
                {[r.approved, r.denied, r.other, r.open, r.counted].map((n, i) => (
                  <td key={HEADS[i]} className={`p-2 text-right tabular-nums ${PHONE_FOLDED.has(HEADS[i]!) ? "max-sm:hidden" : ""}`}>{formatInt(n)}{" "}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollBox>{" "}
      {rows.some((r) => r.form === "I-130") ? <I130CategoryNote className="mt-2" /> : null}{" "}
      {without.length ? (
        <p className="mt-2 max-w-2xl text-base leading-relaxed">
          <KeepWhole>{`No figure for ${without.join(" or ")}: the sample hasn't checked a case of it with a known filing month.`}</KeepWhole>
        </p>
      ) : null}{" "}
      <p className="mt-2 text-base">
        <Link href="/uscis-decisions" className="link inline-flex min-h-11 items-center">
          Approvals and denials day by day
        </Link>
      </p>
      </SectionFold>
    </section>
  );
}
