import { longDate } from "@convex/lib/months";

const DATA_PAGE = "https://www.uscis.gov/tools/reports-and-studies/immigration-and-citizenship-data";

/** The last day a stored "as of" stands for: a date as it is, a month's last day, or a federal fiscal quarter's ("2026-Q3" ends June 30, 2026). */
export function quarterlyDay(asOf: string): string {
  const q = /^(\d{4})-?Q([1-4])$/.exec(asOf);
  const iso = q ? [`${Number(q[1]) - 1}-12-31`, `${q[1]}-03-31`, `${q[1]}-06-30`, `${q[1]}-09-30`][Number(q[2]) - 1]! : asOf;
  const month = /^(\d{4})-(\d{2})$/.exec(iso);
  const day = month ? new Date(Date.UTC(Number(month[1]), Number(month[2]), 0)).toISOString().slice(0, 10) : iso;
  return longDate(day) ?? asOf;
}

/** A quarterly USCIS source said as a person would say it, never as the file's name. */
export function UscisQuarterlySource({ asOf }: { asOf: string }) {
  return (
    <a href={DATA_PAGE} target="_blank" rel="noopener noreferrer" className="link">
      {`USCIS's quarterly count, as of ${quarterlyDay(asOf)}`}
    </a>
  );
}
