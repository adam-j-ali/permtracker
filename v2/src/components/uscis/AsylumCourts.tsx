import Link from "next/link";

import { DataProvenance } from "@/components/data/DataProvenance";
import { PageSection } from "@/components/data/PageSection";
import { KeepWhole } from "@/components/ui/keep-whole";
import { ScrollBox } from "@/components/ui/scroll-box";
import { formatAsOf } from "@/lib/dolFormat";
import { courtHref, COURTS_PATH, shownCourts, type EoirDoc } from "@/lib/eoirCourts";
import { formatInt, formatShare } from "@/lib/format";

/** How many of the courts with the most cases waiting are listed. */
const BUSIEST = 10;

const grantShare = (a: { decided: number; granted: number } | null) => (a && a.decided > 0 ? formatShare(a.granted / a.decided) : "too few");

/**
 * Asylum in immigration court, from EOIR's case data: the nationwide figure and the busiest courts. USCIS's asylum
 * offices publish no time, so these are court cases and the section says so.
 */
export function AsylumCourts({ doc }: { doc: EoirDoc }) {
  const n = doc.national;
  const courts = shownCourts(doc).slice(0, BUSIEST);
  const asylum = n.asylum && n.asylum.decided > 0 ? n.asylum : null;
  return (
    <PageSection id="courts" title="Asylum in immigration court">
      <p className="mt-3 max-w-3xl text-base leading-relaxed text-soft" data-answer="">
        <KeepWhole>
          {`These figures are immigration court cases. USCIS's asylum offices publish no processing time for the I-589. ${
            asylum
              ? `In court, judges decided ${formatInt(asylum.decided)} asylum applications in cases that ended in FY${doc.fy} and granted ${formatInt(asylum.granted)} of them (${formatShare(asylum.granted / asylum.decided)}). `
              : ""
          }${formatInt(n.pending)} court cases of every kind were waiting on ${formatAsOf(doc.as_of)}.`}
        </KeepWhole>
      </p>
      <ScrollBox label="The courts with the most cases waiting" className="mt-5">
        <table className="w-full text-left text-base">
          <caption className="sr-only">The ten immigration courts with the most cases waiting</caption>
          <thead>
            <tr className="border-b-2 border-border">
              <th scope="col" className="py-2 pr-3 font-bold">Court{" "}</th>
              <th scope="col" className="py-2 pr-3 text-right font-bold">Waiting{" "}</th>
              <th scope="col" className="py-2 text-right font-bold">Asylum granted</th>
            </tr>
          </thead>
          <tbody>
            {courts.map((c) => (
              <tr key={c.code} className="border-b border-border">
                <th scope="row" className="pr-3 font-normal">
                  <Link href={courtHref(c)} className="link inline-flex min-h-11 items-center font-semibold">
                    {c.title}
                  </Link>{" "}
                </th>
                <td className="pr-3 text-right tabular-nums">{formatInt(c.pending)}{" "}</td>
                <td className="text-right tabular-nums">{grantShare(c.asylum)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollBox>
      <p className="mt-4 max-w-3xl text-sm leading-relaxed text-soft">
        {`Waiting counts court cases of every kind, not asylum alone. Asylum granted is the share of asylum applications judges decided in FY${doc.fy}; withdrawn and abandoned ones aren't counted. `}
        <Link href={COURTS_PATH} className="link -my-3 inline-flex min-h-11 items-center font-bold">
          Every immigration court
        </Link>
      </p>
      <DataProvenance datasets={["eoir-courts"]} ask={false} />
    </PageSection>
  );
}
