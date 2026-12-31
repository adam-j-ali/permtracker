import { ColumnChartClient } from "@/components/numbers/ColumnChartClient";
import { IntentLink } from "@/components/ui/intent-link";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { formatAsOf } from "@/lib/dolFormat";
import { formatInt } from "@/lib/format";
import { paceWords } from "@/lib/officeWait";
import { CARD_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { fieldOfficeName, officeByCode, officeHref, officeKey } from "@/lib/uscisOffices";
import { FAMILY_I485, type UscisPosted } from "@/lib/uscisPosted";
import { monthsPhrase } from "@/lib/uscisQuarterlyShape";

/** Fewer offices than this is no comparison. */
const LEAST_OFFICES = 10;
/** How many offices each end of the line names. */
const NAMED = 4;

const COLUMN = { good: "green", warn: "yellow", bad: "red" } as const;

interface Timed { code: string; name: string; months: number; tone: keyof typeof COLUMN }

/** Every field office USCIS posts a family-based I-485 time for, quickest first. */
export function timedOffices(posted: UscisPosted | null): Timed[] {
  const rows = (posted?.newest ?? []).flatMap((r) => {
    const office = r.form === "I-485" && r.subtype === FAMILY_I485 && r.posted !== null ? officeByCode(officeKey(r.office)) : undefined;
    return office ? [{ code: office.code, name: fieldOfficeName(office), months: r.posted! }] : [];
  });
  return rows
    .map((o) => ({ ...o, tone: paceWords(rows.filter((r) => r.months < o.months).length, rows.length).tone }))
    .sort((a, b) => a.months - b.months || a.name.localeCompare(b.name));
}

/**
 * Which offices are quick and which are slow, as one picture: a column an office, shortest posted time first, each
 * opening its office. The one per-office time USCIS posts for an I-485 is the family-based one.
 */
export function OfficeSpread({ posted, className }: { posted: UscisPosted | null; className?: string }) {
  const offices = timedOffices(posted);
  if (!posted || offices.length < LEAST_OFFICES) return null;
  const quickest = offices[0]!;
  const slowest = offices.at(-1)!;
  const ends = [
    { title: "The quickest", list: offices.slice(0, NAMED) },
    { title: "The slowest", list: offices.slice(-NAMED).reverse() },
  ];
  return (
    <section id="quick-and-slow" aria-labelledby="quick-and-slow-h" className={className}>
      <h2 id="quick-and-slow-h" className={SECTION_TITLE}>
        Which field offices are quick or slow?
      </h2>{" "}
      <p className="mt-2 max-w-2xl text-base leading-relaxed">
        {keepWhole(`From ${monthsPhrase(quickest.months)} at ${quickest.name} to ${monthsPhrase(slowest.months)} at ${slowest.name}, for a family-based I-485.`)}
      </p>{" "}
      <ColumnChartClient
        className="mt-4"
        columns={offices.map((o) => ({
          key: o.code,
          value: o.months,
          label: o.name,
          tone: COLUMN[o.tone],
          tip: `${o.name}\n${monthsPhrase(o.months)}`,
          href: officeHref(o.code) ?? undefined,
        }))}
        label="USCIS's posted time for a family-based I-485 at each field office, quickest first"
        unit="months"
        first="Quickest "
        last="Slowest"
        height="h-40 sm:h-48"
      />{" "}
      <div className="mt-5 grid max-w-3xl grid-cols-1 gap-x-10 gap-y-5 [&>*]:min-w-0 sm:grid-cols-2">
        {ends.map((end) => (
          <div key={end.title}>
            <h3 className={CARD_TITLE}>{end.title}</h3>{" "}
            <ul className="mt-1">
              {end.list.map((o) => (
                <li key={o.code} className="flex items-center justify-between gap-4 border-b border-border">
                  <IntentLink href={officeHref(o.code) ?? "#every-office"} className="link inline-flex min-h-11 items-center text-base font-semibold">
                    {o.name}
                  </IntentLink>{" "}
                  <span className="shrink-0 text-base tabular-nums">{monthsPhrase(o.months)}</span>{" "}
                </li>
              ))}
            </ul>{" "}
          </div>
        ))}
      </div>{" "}
      <p className="mt-3 max-w-2xl text-sm leading-relaxed text-soft">
        <KeepWhole>{`The time within which USCIS finished 8 in 10 cases at each of ${formatInt(offices.length)} offices, posted ${formatAsOf(posted.published) ?? posted.published}. For employment-based cases it posts one time for every office together.`}</KeepWhole>
      </p>
    </section>
  );
}
