import { PageSection } from "@/components/data/PageSection";
import { KeepWhole } from "@/components/ui/keep-whole";
import { PendingLink } from "@/components/ui/pending-link";
import { formatInt } from "@/lib/format";
import { searchRows } from "@/lib/search/rowsHref";
import { searchOn } from "@/lib/search/switch";
import { asylumYears, fearYears, type AsylumMonth, type FearRow } from "@/lib/uscisRecords";
import { AsylumYearsByOffice, FearYearsByOffice, type OfficeYears } from "./AsylumYearsCharts";

export const ASYLUM_HISTORY_ID = "asylum-office-history";
export const ASYLUM_HISTORY_LABEL = "Asylum offices by year";
export const FEAR_SCREENINGS_ID = "fear-screenings";
export const FEAR_SCREENINGS_LABEL = "Fear screenings";

const RECEIVED_SET = "uscis-asylum-office-months";
const FEAR_SET = "uscis-fear-office-months";

/** The words that date every figure here: the record stops and leaves years out. */
export const ASYLUM_YEARS_NOTE =
  "USCIS published these by office from fiscal year 2010 to December 2024, some offices and years only in part, and nothing for 2020, 2021 or 2024. It's history, and today's counts may be very different.";

/** Every office's figures together, then each office's own. */
function byOffice<T>(rows: readonly { office: string }[], years: (office?: string) => T): OfficeYears<T>[] {
  const names = [...new Set(rows.map((r) => r.office))].sort();
  return [{ office: null, years: years() }, ...names.map((office) => ({ office, years: years(office) }))];
}

function RowsLink({ set, label }: { set: string; label: string }) {
  return searchOn() ? (
    <PendingLink href={searchRows(set)} className="link mt-2 flex min-h-11 items-center font-bold">
      {label}
    </PendingLink>
  ) : null;
}

/** The I-589 page's history of the asylum offices: all offices by year, then each one. */
export function AsylumHistory({ rows }: { rows: readonly AsylumMonth[] }) {
  const years = asylumYears(rows);
  const full = years.filter((y) => y.months === 12 && y.received !== null && y.completed !== null).at(-1);
  if (!years.length) return null;
  return (
    <PageSection id={ASYLUM_HISTORY_ID} title="Asylum office cases, year by year" foldOnPhone foldLine="Received, completed and waiting, FY2010 to December 2024.">
      <p className="mt-3 max-w-3xl text-base leading-relaxed text-soft" data-answer="">
        <KeepWhole>
          {`${full ? `USCIS's asylum offices received ${formatInt(full.received!)} I-589s and completed ${formatInt(full.completed!)} in fiscal year ${full.fy}. ` : ""}${ASYLUM_YEARS_NOTE}`}
        </KeepWhole>
      </p>{" "}
      <AsylumYearsByOffice offices={byOffice(rows, (office) => asylumYears(rows, office))} />{" "}
      <RowsLink set={RECEIVED_SET} label="Every office and month in the search, with a CSV" />
    </PageSection>
  );
}

/** The I-589 page's credible and reasonable fear screenings, all offices then each. */
export function FearScreenings({ rows }: { rows: readonly FearRow[] }) {
  if (!rows.length) return null;
  const last = fearYears(rows, "credible").filter((y) => y.months === 12 && y.found !== null).at(-1);
  const screened = (office?: string) => ({ credible: fearYears(rows, "credible", office), reasonable: fearYears(rows, "reasonable", office) });
  return (
    <PageSection id={FEAR_SCREENINGS_ID} title="Credible and reasonable fear screenings" foldOnPhone foldLine="How each year came out, FY2010 to December 2024.">
      <p className="mt-3 max-w-3xl text-base leading-relaxed text-soft" data-answer="">
        <KeepWhole>
          {`${last ? `In fiscal year ${last.fy} asylum officers found a credible fear in ${formatInt(last.found!)} cases and didn't in ${formatInt(last.notFound ?? 0)}. ` : ""}A credible fear screening is given at the border or a port of entry, and a reasonable fear screening when a removal order is reinstated. ${ASYLUM_YEARS_NOTE}`}
        </KeepWhole>
      </p>{" "}
      <FearYearsByOffice offices={byOffice(rows, screened)} />{" "}
      <RowsLink set={FEAR_SET} label="Every office, screening and month in the search, with a CSV" />
    </PageSection>
  );
}
