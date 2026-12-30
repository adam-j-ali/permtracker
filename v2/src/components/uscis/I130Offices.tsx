import { IntentLink } from "@/components/ui/intent-link";

import { UscisQuarterlySource } from "@/components/uscis/UscisQuarterlySource";
import { DataProvenance } from "@/components/data/DataProvenance";
import { FinePrint } from "@/components/data/FinePrint";
import { PageSection } from "@/components/data/PageSection";
import { I130OfficeTable } from "@/components/uscis/I130OfficeTable";
import { KeepWhole } from "@/components/ui/keep-whole";
import { formatAsOf } from "@/lib/dolFormat";
import type { I130Offices as OfficeCounts } from "@/lib/db/uscisQuarterly";
import { formatInt } from "@/lib/format";
import { searchRows } from "@/lib/search/rowsHref";
import { searchOn } from "@/lib/search/switch";

const WORDS = {
  "I-130": { title: "The I-130 at each USCIS office", noun: "I-130s", thing: "a petition", dataset: "uscis-i130-offices" },
  "N-400": { title: "The N-400 at each USCIS field office", noun: "N-400s", thing: "an application", dataset: "uscis-n400-offices" },
} as const;

/** One form at each USCIS office, from USCIS's quarterly file. */
export function I130Offices({ data, form = "I-130" }: { data: OfficeCounts; form?: keyof typeof WORDS }) {
  const { total, offices } = data;
  const { title, noun, thing, dataset } = WORDS[form];
  const busiest = offices.find((o) => o.pending !== null);
  const split =
    total.immediatePending !== null && total.otherPending !== null
      ? ` Of those, ${formatInt(total.immediatePending)} are for the spouse, parent or young child of a U.S. citizen, and ${formatInt(total.otherPending)} are in the family preference categories.`
      : "";
  return (
    <PageSection id="offices" title={title} foldOnPhone foldOnWide foldLine={`${formatInt(total.pending)} ${noun} waiting on ${formatAsOf(data.quarterEnd)}, office by office.`}>
      <p className="mt-3 max-w-3xl text-base leading-relaxed text-soft" data-answer="">
        <KeepWhole>
          {`${formatInt(total.pending)} ${noun} were waiting for a decision on ${formatAsOf(data.quarterEnd)}, by USCIS's count.${split}${
            busiest ? ` The most are at ${busiest.office}: ${formatInt(busiest.pending!)}.` : ""
          }`}
        </KeepWhole>
      </p>
      <div className="mt-5">
        <I130OfficeTable rows={offices} form={form} />
      </div>{" "}
      {searchOn() ? (
        <p className="mt-3">
          <IntentLink href={searchRows(dataset)} prefetch={false} className="link inline-flex min-h-11 items-center font-bold">
            <KeepWhole>{`Every office, quarter by quarter, in the search`}</KeepWhole>
          </IntentLink>
        </p>
      ) : null}{" "}
      <FinePrint summary="What these counts mean, and their source" className="mt-4">
        <p>
          <KeepWhole>
            {`USCIS counts ${thing} at the office that holds it, which may not be the office nearest to you. Pending means still waiting on the quarter's last day, so a big count shows a busy office and doesn't tell you how long one case will take. “Withheld” is a cell USCIS leaves out because it's too small.`}
          </KeepWhole>
        </p>{" "}
        <p>
          Source: <UscisQuarterlySource asOf={data.quarterEnd} />.
        </p>
      </FinePrint>
      <DataProvenance datasets={[dataset]} ask={false} />
    </PageSection>
  );
}
