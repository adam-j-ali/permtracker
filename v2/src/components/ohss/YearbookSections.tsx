import { BarRows } from "@/components/data/BarRows";
import { PageSection } from "@/components/data/PageSection";
import { ColumnChart } from "@/components/numbers/ColumnChart";
import { formatInt, formatShareOf } from "@/lib/format";
import { OHSS_STATE_PAGE, OHSS_YEARBOOK_PAGE, topCountries, type CountryTable, type OhssYearbook, type StateYear } from "@/lib/ohssYearbook";

const SUBHEAD = "mt-8 mb-3 font-heading text-lg font-bold";
const COUNTRIES = 10;

function Years({ rows, label, unit }: { rows: readonly { fy: number; n: number }[]; label: string; unit: string }) {
  return (
    <ColumnChart
      columns={rows.map(({ fy, n }) => ({ key: String(fy), label: `FY ${fy}`, value: n, tip: `Fiscal year ${fy}\n${formatInt(n)} ${unit}` }))}
      label={label}
      unit={unit}
      first={`FY ${rows[0]!.fy}`}
      last={`FY ${rows.at(-1)!.fy}`}
    />
  );
}

function Countries({ table, label }: { table: CountryTable; label: string }) {
  const total = table.total.at(-1)!;
  return (
    <BarRows
      label={label}
      rows={topCountries(table, COUNTRIES).map(({ name, n }) => ({
        key: name,
        label: name,
        value: n,
        text: `${formatShareOf(n, total)} (${formatInt(n)})`,
        tone: "blue",
      }))}
    />
  );
}

const yearsOf = (table: { years: number[]; total: number[] }) => table.years.map((fy, i) => ({ fy, n: table.total[i]! }));

function Source({ href, children }: { href: string; children: string }) {
  return (
    <p className="mt-4 max-w-2xl text-base text-soft">
      {"From Homeland Security's "}
      <a href={href} className="link" target="_blank" rel="noopener noreferrer">
        {children}
      </a>
      , rounded to the nearest 10. A year runs October to September.
    </p>
  );
}

/** Every green card granted, inside the country and abroad, by country of birth, kind and year. */
export function GreenCardsGranted({ yearbook }: { yearbook: OhssYearbook }) {
  const { fy, greenCards, classes } = yearbook;
  const total = greenCards.total.at(-1)!;
  const [first] = topCountries(greenCards, 1);
  return (
    <PageSection
      id="all-green-cards"
      title={`Every green card granted in fiscal year ${fy}`}
      lede={`${formatInt(total)} people got a green card, counting those granted inside the United States. ${first!.name} was the largest country of birth, with ${formatInt(first!.n)}.`}
    >
      <h3 className="mb-3 font-heading text-lg font-bold">Country of birth</h3>
      <Countries table={greenCards} label={`Green cards by country of birth, fiscal year ${fy}`} />{" "}
      <h3 className={SUBHEAD}>Kind of green card</h3>
      <BarRows
        label={`Green cards by kind, fiscal year ${fy}`}
        rows={classes.classes.map((c) => ({
          key: c.name,
          label: c.name,
          value: c.values.at(-1)!,
          text: `${formatShareOf(c.values.at(-1)!, total)} (${formatInt(c.values.at(-1)!)})`,
          tone: "blue",
        }))}
      />{" "}
      <h3 className={SUBHEAD}>Year by year</h3>
      <Years rows={yearsOf(greenCards)} label="Green cards granted each fiscal year" unit="green cards" />{" "}
      <Source href={OHSS_YEARBOOK_PAGE}>Yearbook of Immigration Statistics</Source>
    </PageSection>
  );
}

/** Who became a citizen, by country of birth and year. */
export function NewCitizens({ yearbook }: { yearbook: OhssYearbook }) {
  const { fy, citizens } = yearbook;
  const total = citizens.total.at(-1)!;
  const [first] = topCountries(citizens, 1);
  return (
    <PageSection
      id="new-citizens"
      title={`Who became a citizen in fiscal year ${fy}`}
      lede={`${formatInt(total)} people were naturalized. ${first!.name} was the largest country of birth, with ${formatInt(first!.n)}.`}
    >
      <h3 className="mb-3 font-heading text-lg font-bold">Country of birth</h3>
      <Countries table={citizens} label={`New citizens by country of birth, fiscal year ${fy}`} />{" "}
      <h3 className={SUBHEAD}>Year by year</h3>
      <Years rows={yearsOf(citizens)} label="People naturalized each fiscal year" unit="people" />{" "}
      <Source href={OHSS_YEARBOOK_PAGE}>Yearbook of Immigration Statistics</Source>
    </PageSection>
  );
}

/** One state's green cards and new citizens, year by year. `rows` are that state's, oldest first. */
export function StateGreenCards({ rows, place }: { rows: readonly StateYear[]; place: string }) {
  const green = rows.flatMap((r) => (r.greenCards === null ? [] : [{ fy: r.fy, n: r.greenCards }]));
  const citizens = rows.flatMap((r) => (r.naturalizations === null ? [] : [{ fy: r.fy, n: r.naturalizations }]));
  if (!green.length || !citizens.length) return null;
  const newest = rows.at(-1)!;
  return (
    <PageSection
      id="green-cards-and-citizens"
      title="Green cards and new citizens"
      lede={`In fiscal year ${newest.fy}, ${formatInt(green.at(-1)!.n)} people living in ${place} got a green card and ${formatInt(citizens.at(-1)!.n)} became citizens.`}
    >
      <h3 className="mb-3 font-heading text-lg font-bold">Green cards</h3>
      <Years rows={green} label={`Green cards granted to people living in ${place}, by fiscal year`} unit="green cards" />{" "}
      <h3 className={SUBHEAD}>New citizens</h3>
      <Years rows={citizens} label={`People naturalized who live in ${place}, by fiscal year`} unit="people" />{" "}
      <Source href={OHSS_STATE_PAGE}>state immigration data</Source>
    </PageSection>
  );
}
