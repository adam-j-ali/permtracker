import { DataProvenance } from "@/components/data/DataProvenance";
import { FinePrint } from "@/components/data/FinePrint";
import { PageSection } from "@/components/data/PageSection";
import { I130OfficeTable } from "@/components/uscis/I130OfficeTable";
import { KeepWhole } from "@/components/ui/keep-whole";
import { formatAsOf } from "@/lib/dolFormat";
import type { I130Offices as OfficeCounts } from "@/lib/db/uscisQuarterly";
import { formatInt } from "@/lib/format";

/** The I-130 at each USCIS office, from USCIS's quarterly file. */
export function I130Offices({ data }: { data: OfficeCounts }) {
  const { total, offices } = data;
  const busiest = offices.find((o) => o.pending !== null);
  const split =
    total.immediatePending !== null && total.otherPending !== null
      ? ` Of those, ${formatInt(total.immediatePending)} are for the spouse, parent or young child of a U.S. citizen, and ${formatInt(total.otherPending)} are in the family preference categories.`
      : "";
  return (
    <PageSection id="offices" title="The I-130 at each USCIS office">
      <p className="mt-3 max-w-3xl text-base leading-relaxed text-soft" data-answer="">
        <KeepWhole>
          {`${formatInt(total.pending)} I-130s were waiting for a decision on ${formatAsOf(data.quarterEnd)}, by USCIS's count.${split}${
            busiest ? ` The most are at ${busiest.office}: ${formatInt(busiest.pending!)}.` : ""
          }`}
        </KeepWhole>
      </p>
      <div className="mt-5">
        <I130OfficeTable rows={offices} />
      </div>{" "}
      <FinePrint summary="What these counts mean, and their source" className="mt-4">
        <p>
          <KeepWhole>
            {"USCIS counts a petition at the office that holds it, which may not be the office nearest to you. Pending means still waiting on the quarter's last day, so a big count shows a busy office and doesn't tell you how long one petition will take. “Withheld” is a cell USCIS leaves out because it's too small."}
          </KeepWhole>
        </p>{" "}
        <p>
          Source: USCIS, {data.sourceFile}, through {formatAsOf(data.quarterEnd)}.
        </p>
      </FinePrint>
      <DataProvenance datasets={["uscis-i130-offices"]} />
    </PageSection>
  );
}
