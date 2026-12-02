import Link from "next/link";
import { Fragment } from "react";

import { ChartTips } from "@/components/data/ChartTips";
import { keepWhole } from "@/components/ui/keep-whole";
import { cn } from "@/lib/utils";
import { MONTH_ABBR, MONTH_NAMES } from "@convex/lib/months";

/**
 * Where USCIS is with each form, as a picture (Dec 2 2026: the homepage's USCIS band was a form and four text cards).
 * One row a form, its last receipt months as bars of how the online cases filed that month stand now, oldest on the
 * left: approved, denied or closed, withdrawn, still waiting, the shares the USCIS board draws from the same record. The
 * month USCIS has reached (decided at least half of, `formReached`) carries the lime edge. Each bar names its figures
 * on hover and to a screen reader; the legend names the colours in words.
 */

export interface StripMonth {
  /** YYYY-MM. */
  month: string;
  /** Shares of the month's counted cases, 0 to 1. */
  approved: number;
  closed: number;
  withdrawn: number;
  open: number;
  counted: number;
}

export interface FormStrip {
  form: string;
  name: string;
  /** The month USCIS has reached, YYYY-MM, or null. */
  reached: string | null;
  /** Oldest first. */
  months: readonly StripMonth[];
  /** Where a reader goes for the form's months and blocks. */
  href: string;
}

const PARTS = [
  { key: "approved", text: "Approved", fill: "bg-data-good" },
  { key: "closed", text: "Denied or closed", fill: "bg-data-bad" },
  { key: "withdrawn", text: "Withdrawn", fill: "bg-data-purple-ink" },
  { key: "open", text: "Still waiting", fill: "bg-data-warn" },
] as const;

const pct = (x: number) => `${Math.round(x * 100)}%`;
const monthName = (m: string) => `${MONTH_NAMES[Number(m.slice(5, 7)) - 1] ?? ""} ${m.slice(0, 4)}`;
const short = (m: string) => MONTH_ABBR[Number(m.slice(5, 7)) - 1] ?? "";

/** `quiet`: on a narrow screen with many months, every other label steps aside so the names never touch. */
function Bar({ m, form, reached, quiet }: { m: StripMonth; form: string; reached: boolean; quiet: boolean }) {
  const words = `${form}, filed ${monthName(m.month)}: ${pct(m.approved)} approved, ${pct(m.closed)} denied or closed, ${pct(
    m.withdrawn,
  )} withdrawn, ${pct(m.open)} still waiting, of ${m.counted.toLocaleString("en-US")} cases${reached ? ". USCIS has reached this month" : ""}`;
  return (
    <li className="flex min-w-0 flex-col items-center gap-1" data-tip={words.replace(/: /, "\n").replaceAll(", ", "\n")}>
      <span
        role="img"
        aria-label={words}
        className={cn(
          "flex h-16 w-full flex-col-reverse overflow-hidden border-2 sm:h-20",
          reached ? "border-primary outline outline-2 outline-offset-1 outline-primary" : "border-[var(--object-border)]",
        )}
      >
        {PARTS.map((p) => (
          <span key={p.key} className={cn("block w-full shrink-0", p.fill)} style={{ height: `${Math.max(0, m[p.key]) * 100}%` }} />
        ))}
      </span>{" "}
      <span
        className={cn("text-sm tabular-nums", reached ? "font-bold text-foreground" : "text-muted-foreground", quiet && !reached && "max-sm:invisible")}
      >
        {short(m.month)}
      </span>
    </li>
  );
}

export function UscisMonthsPicture({ strips }: { strips: readonly FormStrip[] }) {
  if (strips.length === 0) return null;
  return (
    <div className="object p-4 sm:p-6">
      <ChartTips label="Where USCIS is with each form, by the month a case was filed">
        <div className="space-y-5">
          {strips.map((s) => (
            <div key={s.form} className="grid grid-cols-1 gap-2 sm:grid-cols-[9.5rem_minmax(0,1fr)] sm:items-center sm:gap-4 [&>*]:min-w-0">
              <div>
                <Link href={s.href} className="link inline-flex min-h-11 items-center font-heading text-base font-bold">
                  {keepWhole(s.name)}
                </Link>{" "}
                {s.reached ? (
                  <p className="text-sm text-muted-foreground">
                    Reached <span className="font-semibold text-foreground">{monthName(s.reached)}</span>
                  </p>
                ) : null}
              </div>{" "}
              <ol className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${s.months.length}, minmax(0, 1fr))` }}>
                {s.months.map((m, i) => (
                  <Fragment key={m.month}>
                    {" "}
                    <Bar m={m} form={s.form} reached={m.month === s.reached} quiet={s.months.length > 9 && (s.months.length - 1 - i) % 2 === 1} />
                  </Fragment>
                ))}
              </ol>
            </div>
          ))}
        </div>
      </ChartTips>{" "}
      <ul className="mt-5 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {PARTS.map((p) => (
          <li key={p.key} className="flex items-center gap-2">
            <span aria-hidden="true" className={cn("size-3 border border-[var(--object-border)]", p.fill)} />
            {p.text}{" "}
          </li>
        ))}
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="size-3 outline outline-2 outline-primary" />
          The month USCIS has reached{" "}
        </li>
      </ul>
    </div>
  );
}
