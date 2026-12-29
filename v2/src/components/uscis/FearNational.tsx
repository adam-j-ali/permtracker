import { PageSection } from "@/components/data/PageSection";
import { ColumnChart } from "@/components/numbers/ColumnChart";
import { KeepWhole } from "@/components/ui/keep-whole";
import { formatInt } from "@/lib/format";
import { ANNUAL_REPORTS_PAGE, type FearYear } from "@/lib/uscisAnnualReport";

/** Fear screenings over every asylum office, from USCIS's annual report, which covers the years its office files skip. */
export function FearNational({ years }: { years: readonly FearYear[] }) {
  if (!years.length) return null;
  const newest = years.at(-1)!;
  return (
    <PageSection
      id="fear-screenings-all-offices"
      title="Fear screenings across every office"
      lede={`In fiscal year ${newest.fy}, ${formatInt(newest.credibleReferred)} people were referred for a credible fear screening and USCIS completed ${formatInt(newest.credibleCompleted)}.`}
      foldOnPhone
      foldLine="Referred and completed by fiscal year, from USCIS's annual report."
    >
      <ColumnChart
        columns={years.map((y) => ({
          key: `FY${y.fy}`,
          label: `FY${y.fy}`,
          value: y.credibleReferred,
          tip: `FY${y.fy}\n${formatInt(y.credibleReferred)} credible fear referrals\n${formatInt(y.credibleCompleted)} completed\n${formatInt(y.reasonableReferred)} reasonable fear referrals\n${formatInt(y.reasonableCompleted)} completed`,
        }))}
        label="Credible fear referrals across every asylum office, by fiscal year"
        unit="referrals"
        first={`FY${years[0]!.fy}`}
        last={`FY${newest.fy}`}
      />{" "}
      <p className="mt-4 max-w-2xl text-base text-soft">
        <KeepWhole>{"From USCIS's "}</KeepWhole>
        <a href={ANNUAL_REPORTS_PAGE} className="link" target="_blank" rel="noopener noreferrer">
          yearly statistical report
        </a>
        , rounded to the nearest hundred. A year&apos;s completions can include referrals from the year before.
      </p>
    </PageSection>
  );
}
