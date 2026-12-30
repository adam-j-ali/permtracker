import { IntentLink } from "@/components/ui/intent-link";

import { keepWhole, KeepWhole } from "@/components/ui/keep-whole";
import { I130CategoryNote } from "@/components/uscis/I130Categories";
import { FoldedFigures } from "@/components/ui/phone-table";
import { PagedTable } from "@/components/ui/paged-table";
import { SectionFold } from "@/components/ui/section-fold";
import { formatAsOf } from "@/lib/dolFormat";
import { formatInt } from "@/lib/format";
import { formEndings, OTHER_FORMS } from "@/lib/uscis/formEndings";
import type { SampleMonthsDoc } from "@/lib/uscisSample";
import { withIoeNumbers } from "@convex/lib/receiptWords";

const HEADS = ["Approved", "Denied", "Withdrawn or closed", "Revoked or ended", "Still open", "Cases checked"] as const;
// A phone keeps approved and still open as columns; the rest print under the form's name.
const PHONE_FOLDED = new Set<string>(["Denied", "Withdrawn or closed", "Revoked or ended", "Cases checked"]);

/** A form whose denials the status words don't name has no count to print. */
const countOf = (n: number | null) => (n === null ? "Not shown" : formatInt(n));

/** A form's counts, in HEADS' order. */
const endings = (r: ReturnType<typeof formEndings>["rows"][number]) => [r.approved, r.denied, r.other, r.revoked, r.open, r.counted];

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
      <PagedTable
        label="How each form's cases have ended"
        className="mt-4"
        tableClassName="w-full border-2 border-border bg-card text-left text-sm"
        headClassName="border-b-2 border-border"
        noun="forms"
        columns={[
          { label: "Form", className: "p-2 font-bold", keys: rows.map((r) => r.form) },
          ...HEADS.map((h, i) => ({
            label: h,
            className: "p-2 text-right font-bold",
            keys: rows.map((r) => endings(r)[i] ?? -1),
            descending: true,
            fold: PHONE_FOLDED.has(h),
          })),
        ]}
        rows={rows.map((r) => (
              <tr key={r.form} className="border-t border-border/40 max-sm:[&>td]:align-top">
                <th scope="row" className="p-2 font-bold max-sm:align-top min-[360px]:max-sm:w-3/5">
                  {r.form === OTHER_FORMS ? r.form : keepWhole(r.form)}{" "}
                  <FoldedFigures across
                    wrap
                    items={[
                      { key: "denied", label: "Denied", value: countOf(r.denied) },
                      { key: "other", label: "Withdrawn or closed", value: formatInt(r.other) },
                      { key: "revoked", label: "Revoked or ended", value: formatInt(r.revoked) },
                      { key: "counted", label: "Cases checked", value: formatInt(r.counted) },
                    ]}
                  />
                </th>
                {endings(r).map((n, i) => (
                  <td key={HEADS[i]} className={`p-2 text-right tabular-nums ${PHONE_FOLDED.has(HEADS[i]!) ? "max-sm:hidden" : ""}`}>{countOf(n)}{" "}</td>
                ))}
              </tr>
            ))}
      />{" "}
      {rows.some((r) => r.denied === null) ? (
        <p className="mt-2 max-w-2xl text-base leading-relaxed">
          <KeepWhole>{`"Not shown": USCIS's online status hardly ever names a denial for the ${rows.filter((r) => r.denied === null).map((r) => r.form).join(" or ")}. USCIS mails its decision.`}</KeepWhole>
        </p>
      ) : null}{" "}
      {rows.some((r) => r.form === "I-130") ? <I130CategoryNote className="mt-2" /> : null}{" "}
      {without.length ? (
        <p className="mt-2 max-w-2xl text-base leading-relaxed">
          <KeepWhole>{`No figure for ${without.join(" or ")}: the sample hasn't checked a case of it with a known filing month.`}</KeepWhole>
        </p>
      ) : null}{" "}
      <p className="mt-2 text-base">
        <IntentLink href="/uscis-decisions" className="link inline-flex min-h-11 items-center">
          Approvals and denials day by day
        </IntentLink>
      </p>
      </SectionFold>
    </section>
  );
}
