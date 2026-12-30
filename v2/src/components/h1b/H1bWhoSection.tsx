import { BarRows, type BarRow } from "@/components/data/BarRows";
import { PageSection } from "@/components/data/PageSection";
import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { KeepWhole } from "@/components/ui/keep-whole";
import { everyYear, H1B_REPORTS_PAGE, topAndRest, type H1bAnnual, type H1bCount } from "@/lib/h1bAnnual";
import { formatDollars, formatInt, formatShareOf } from "@/lib/format";

const SUBHEAD = "mt-8 mb-3 font-heading text-lg font-bold";

function shares(rows: readonly H1bCount[], total: number): BarRow[] {
  return rows.map(([name, n]) => ({
    key: name,
    label: name,
    value: n,
    text: `${formatShareOf(n, total)} (${formatInt(n)})`,
    tone: "blue",
  }));
}

function yearColumns<T extends { fy: number }>(rows: readonly T[], value: (r: T) => number, tip: (r: T) => string): Column[] {
  return everyYear(rows).map(({ fy, row }) => ({
    key: String(fy),
    label: `FY ${fy}`,
    value: row ? value(row) : 0,
    tip: row ? `Fiscal year ${fy}\n${tip(row)}` : `Fiscal year ${fy}\nNot in the reports read here`,
    gap: !row,
  }));
}

/** Who USCIS approved H-1B petitions for, from its yearly reports to Congress: the newest year, then the years. */
export function H1bWhoSection({ annual }: { annual: H1bAnnual }) {
  const { characteristics, petitions } = annual;
  const newest = characteristics.at(-1)!;
  const { fy, approved } = newest;
  const india = newest.country.find(([name]) => name === "India");
  const aged = characteristics.findLast((y) => y.age?.length);
  const counted = petitions.find((p) => p.fy === fy);
  const firstPay = characteristics[0]!;
  const pay = yearColumns(characteristics, (y) => y.pay.all, (y) => `${formatDollars(y.pay.all)} a year`);
  const approvals = yearColumns(
    petitions,
    (p) => p.approved,
    (p) => `${formatInt(p.approved)} approved\n${formatInt(p.filed)} filed`,
  );
  return (
    <PageSection
      id="who-got-h1b"
      title={`Who got an H-1B approved in fiscal year ${fy}`}
      lede={
        `USCIS approved ${formatInt(approved)} H-1B petitions in fiscal year ${fy}` +
        (india ? `, ${formatShareOf(india[1], approved)} of them for people born in India` : "") +
        `. The middle pay was ${formatDollars(newest.pay.all)} a year.`
      }
    >
      <h3 className="mb-3 font-heading text-lg font-bold">Country of birth</h3>
      <BarRows rows={shares(topAndRest(newest.country, 8, approved, "Every other country"), approved)} label={`H-1B approvals by country of birth, fiscal year ${fy}`} />{" "}
      <h3 className={SUBHEAD}>Highest degree</h3>
      <BarRows rows={shares(newest.education, approved)} label={`H-1B approvals by degree, fiscal year ${fy}`} />{" "}
      <h3 className={SUBHEAD}>Kind of job</h3>
      <BarRows rows={shares(topAndRest(newest.occupation, 6, approved, "Every other kind of job"), approved)} label={`H-1B approvals by kind of job, fiscal year ${fy}`} />{" "}
      {aged ? (
        <>
          <h3 className={SUBHEAD}>{`Age, fiscal year ${aged.fy}`}</h3>
          <BarRows rows={shares(aged.age!, aged.approved)} label={`H-1B approvals by age, fiscal year ${aged.fy}`} />{" "}
        </>
      ) : null}
      <h3 className={SUBHEAD}>Middle yearly pay, year by year</h3>
      <ColumnChart
        columns={pay}
        label="Middle yearly pay on approved H-1B petitions, by fiscal year"
        unit="a year"
        format={formatDollars}
        first={`FY ${firstPay.fy}`}
        last={`FY ${fy}`}
      />{" "}
      {petitions.length ? (
        <>
          <h3 className={SUBHEAD}>Petitions approved, year by year</h3>
          <ColumnChart
            columns={approvals}
            label="H-1B petitions approved, by fiscal year"
            unit="petitions"
            first={`FY ${petitions[0]!.fy}`}
            last={`FY ${petitions.at(-1)!.fy}`}
          />{" "}
        </>
      ) : null}
      <p className="mt-4 max-w-2xl text-base text-soft">
        From USCIS&apos;s two yearly{" "}
        <a href={H1B_REPORTS_PAGE} className="link" target="_blank" rel="noopener noreferrer">
          <KeepWhole>{"reports to Congress on H-1B"}</KeepWhole>
        </a>
        . A petition isn&apos;t a person: an extension or a change of employer is counted too.
        {counted && counted.approved !== approved
          ? ` The petitions report gives ${formatInt(counted.approved)} approved for fiscal year ${fy} and the report describing the workers gives ${formatInt(approved)}. The petitions report counts only the first decision on each petition.`
          : ""}
      </p>
    </PageSection>
  );
}
