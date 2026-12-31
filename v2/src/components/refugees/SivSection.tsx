import { PageSection } from "@/components/data/PageSection";
import type { Column } from "@/components/numbers/ColumnChart";
import { ColumnChartClient } from "@/components/numbers/ColumnChartClient";
import { formatInt } from "@/lib/format";
import { SIV_REPORTS_PAGE, type SivYear } from "@/lib/siv";

function columns(years: readonly SivYear[], value: (y: SivYear) => number, tip: (y: SivYear) => string): Column[] {
  return years.map((y) => ({
    key: `FY${y.fy}`,
    label: `FY${y.fy}`,
    value: value(y),
    tip: `FY${y.fy}\n${tip(y)}`,
  }));
}

/** Afghan and Iraqi special immigrant petitions USCIS decided each year, and the visas the older reports count. */
export function SivSection({ years }: { years: readonly SivYear[] }) {
  const newest = years.at(-1)!;
  const issued = years.filter((y) => y.total.visas !== undefined);
  return (
    <PageSection
      id="special-immigrants"
      title="Afghan and Iraqi special immigrants"
      lede={
        `In fiscal year ${newest.fy}, USCIS approved ${formatInt(newest.total.approved)} special immigrant petitions ` +
        `from Afghans and Iraqis and denied ${formatInt(newest.total.denied)}. Special immigrants aren't counted as refugees.`
      }
    >
      <h3 className="mb-3 font-heading text-lg font-bold">Petitions approved</h3>
      <ColumnChartClient
        columns={columns(years, (y) => y.total.approved, (y) =>
          `${formatInt(y.total.approved)} approved\n${formatInt(y.total.filed)} filed\n${formatInt(y.total.denied)} denied\nAfghans ${formatInt(y.afghan.approved)}, Iraqis ${formatInt(y.iraqi.approved)}`)}
        label="Afghan and Iraqi special immigrant petitions approved, by fiscal year"
        unit="approved"
        first={`FY${years[0]!.fy}`}
        last={`FY${newest.fy}`}
      />{" "}
      {issued.length ? (
        <>
          <h3 className="mt-8 mb-3 font-heading text-lg font-bold">Visas and green cards to the applicants and their families</h3>
          <ColumnChartClient
            columns={columns(issued, (y) => y.total.visas! + y.total.familyVisas!, (y) =>
              `${formatInt(y.total.visas!)} to applicants\n${formatInt(y.total.familyVisas!)} to family members`)}
            label="Special immigrant visas issued or status granted, by fiscal year"
            unit="people"
            first={`FY${issued[0]!.fy}`}
            last={`FY${issued.at(-1)!.fy}`}
          />{" "}
        </>
      ) : null}
      <p className="mt-4 max-w-2xl text-base text-soft">
        From USCIS&apos;s{" "}
        <a href={SIV_REPORTS_PAGE} className="link" target="_blank" rel="noopener noreferrer">
          yearly report to Congress
        </a>
        . Petitions are counted for the person applying; family members don&apos;t file one. Since July 2022 new Afghan
        applicants file with the State Department, so USCIS sees fewer of their petitions. Later reports don&apos;t count visas.
      </p>
    </PageSection>
  );
}
