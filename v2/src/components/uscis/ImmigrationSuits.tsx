import { ColumnChart } from "@/components/numbers/ColumnChart";
import { formatInt } from "@/lib/format";
import table from "../../../scripts/data/immigration_suits.json";
import { KeepWhole } from "@/components/ui/keep-whole";
import { SECTION_TITLE } from "@/lib/pageTitle";

const CODES = "https://www.uscourts.gov/sites/default/files/js_044_code_descriptions.pdf";

/**
 * How many immigration lawsuits people take to the federal district courts, a court year at a time, from the US Courts'
 * Table C-2 (scripts/build_immigration_suits.py). The courts file a suit over a delay under this line and count none of
 * them apart, so the words never call the figure a count of delay suits.
 */
export function ImmigrationSuits() {
  const rows = [...table.years].reverse();
  const newest = rows[0]!;
  const first = rows[rows.length - 1]!;
  return (
    <section className="mt-12" aria-labelledby="lawsuits">
      <h2 id="lawsuits" className={SECTION_TITLE}>How many people go to court</h2>{" "}
      <p className="mt-2 max-w-3xl text-base leading-relaxed">
        {`People filed ${formatInt(newest.suits)} immigration lawsuits in the federal district courts in the year to September 30, ${newest.year}, against ${formatInt(first.suits)} in the year to September ${first.year}. `}
        {"Lawsuits over a USCIS delay are among them. The courts don't count those apart from lawsuits over a denial."}
      </p>{" "}
      <div className="mt-5 max-w-3xl">
        <ColumnChart
          label="Immigration lawsuits filed in the federal district courts, by court year"
          unit="Lawsuits"
          first={`Year to Sep ${first.year}`}
          last={`Year to Sep ${newest.year}`}
          columns={table.years.map((r) => ({
            key: String(r.year),
            label: `Year to September ${r.year}`,
            value: r.suits,
            top: formatInt(r.suits),
            tip: `Year to September ${r.year}\n${formatInt(r.suits)} lawsuits`,
          }))}
          topsFrom="sm"
        />
      </div>{" "}
      <p className="mt-4 max-w-3xl text-sm leading-relaxed text-muted-foreground">
        Source: US Courts,{" "}
        <a href={newest.page} className="link" target="_blank" rel="noopener noreferrer">
          <KeepWhole>{"Table C-2"}</KeepWhole>
        </a>
        {`, the line "Other Immigration Actions". `}
        <a href={CODES} className="link" target="_blank" rel="noopener noreferrer">
          The courts&apos; own description
        </a>{" "}
        names complaints that an application to become a permanent resident was never decided. Citizenship applications and
        petitions from people in detention are counted elsewhere and left out here.
      </p>
    </section>
  );
}
