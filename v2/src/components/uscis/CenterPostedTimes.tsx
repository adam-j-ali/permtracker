import { IntentLink } from "@/components/ui/intent-link";

import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { PagedTable } from "@/components/ui/paged-table";
import { SectionFold } from "@/components/ui/section-fold";
import { formatAsOf } from "@/lib/dolFormat";
import type { PostedAtOffice } from "@/lib/postedOffices";
import { centerHref, SERVICE_CENTERS_PATH } from "@/lib/serviceCenters";
import { FORM_PAGES } from "@/lib/uscisForms";
import { officeCodeFor } from "@/lib/uscisOffices";

const SLUG_OF = new Map(FORM_PAGES.map((p) => [p.form, p.slug]));

/** USCIS's posted time for every form at SCOPS and each service center, from its newest posting. */
export function CenterPostedTimes({ rows, published }: { rows: readonly PostedAtOffice[]; published: string }) {
  if (rows.length === 0) return null;
  const offices = new Set(rows.map((r) => r.office));
  // One office for every row is said once above the table, not repeated down a column a phone has no room for.
  const byOffice = offices.size > 1;
  return (
    <section id="scops" className="mt-12 scroll-mt-24 max-sm:mt-0" aria-labelledby="scops-h">
      <SectionFold headingId="scops-h" title={<KeepWhole>{"Posted times at SCOPS and the service centers"}</KeepWhole>} line={`${rows.length} times, as USCIS posted them ${formatAsOf(published)}.`}>
      <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground">
        {`The time within which USCIS decided 8 cases in 10, as posted ${formatAsOf(published)}. SCOPS is USCIS's Service Center Operations.`}
        {offices.size === 1 ? ` This posting gives every time here under one office: ${[...offices][0]}.` : ""}
      </p>{" "}
      <p className="mt-1">
        <IntentLink href={SERVICE_CENTERS_PATH} className="link inline-flex min-h-11 items-center font-bold">
          Which service center has your case
        </IntentLink>
      </p>{" "}
      <PagedTable
        label="Posted times at SCOPS and the service centers"
        noun="times"
        perPage={10}
        className="mt-4"
        boxClassName="border-2 border-border"
        tableClassName={byOffice ? "w-full min-w-[38rem] border-collapse text-left text-sm" : "w-full border-collapse text-left text-sm"}
        headClassName="border-b-2 border-border"
        sortParam="centers"
        columns={[
          { key: "form", label: "Form", className: "p-2.5 font-semibold", keys: rows.map((_, i) => i) },
          { key: "category", label: "Category", className: "p-2.5 font-semibold", keys: rows.map((r) => r.label) },
          ...(byOffice ? [{ key: "office", label: "Office", className: "p-2.5 font-semibold", keys: rows.map((r) => r.office) }] : []),
          { key: "time", label: "8 in 10 within", className: "p-2.5 text-right font-semibold", keys: rows.map((r) => r.months), descending: true },
        ]}
        rows={rows.map((r) => {
          const slug = SLUG_OF.get(r.form);
          return (
            <tr key={`${r.form}|${r.subtype}|${r.office}`} className="border-b border-border/40 last:border-b-0">
              <th scope="row" className="whitespace-nowrap p-2.5 font-mono font-bold">
                {slug ? (
                  <IntentLink href={`/uscis-processing-times/${slug}`} className="link inline-flex min-h-11 items-center">
                    {r.form}
                  </IntentLink>
                ) : (
                  r.form
                )}{" "}
              </th>
              <td className="p-2.5">{keepWhole(r.label)}{" "}</td>
              {byOffice ? (
                <td className="p-2.5">
                  {centerHref(officeCodeFor(r.office)) ? (
                    <IntentLink href={centerHref(officeCodeFor(r.office))!} className="link inline-flex min-h-11 items-center">
                      {r.office}
                    </IntentLink>
                  ) : (
                    r.office
                  )}{" "}
                </td>
              ) : null}
              <td className="whitespace-nowrap p-2.5 text-right font-mono font-bold tabular-nums">{r.text ?? "No figure"}{" "}</td>
            </tr>
          );
        })}
      />
      </SectionFold>
    </section>
  );
}
