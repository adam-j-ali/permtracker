import { ageBetween, type CspaWindow } from "@/lib/perm";
import { ageWords, type CspaTone } from "@/lib/cspaWords";
import { daysBetween } from "@/lib/time";
import { longDayOf } from "@convex/lib/months";
import { formatInt } from "@/lib/format";
import { cn } from "@/lib/utils";

/** A year's length, to put whole ages on a bar measured in days. */
const DAYS_A_YEAR = 365.25;
/** The ages the bar always shows, so the line at 21 sits in the same place. */
const AGES = { low: 18, high: 23 };

/**
 * The CSPA age as one bar: the age on the day a visa was available, with the days the petition was pending hatched off
 * its end, against the line at 21. Every figure is the calculator's own (`calculateCspa`).
 */
export function CspaAgeBar({ birth, turns21, counted, pendingDays, tone }: {
  birth: string;
  turns21: string;
  counted: CspaWindow;
  pendingDays: number;
  /** The verdict's own: an age under 21 whose year to file passed isn't drawn as kept. */
  tone: CspaTone;
}) {
  const atVisa = ageBetween(birth, counted.availableFrom);
  const age = counted.cspaAge!;
  const low = Math.max(0, Math.min(AGES.low, age.years - 1));
  const high = Math.max(AGES.high, atVisa.years + 1);
  const at = (days: number) => `${Math.min(100, Math.max(0, ((days / DAYS_A_YEAR - low) / (high - low)) * 100))}%`;
  const visaDays = daysBetween(birth, counted.availableFrom);
  const ageDays = visaDays - pendingDays;
  const fill = tone === "good" ? "bg-data-good" : "bg-data-bad";

  return (
    <div>
      <p className="text-base font-bold">{`Turns 21 on ${longDayOf(turns21)}`}</p>{" "}
      <div
        role="img"
        aria-label={`Age ${ageWords(atVisa)} when a visa was available, less ${formatInt(pendingDays)} days pending, is a CSPA age of ${ageWords(age)}. The line is at 21.`}
        className="relative mt-3 h-12 border-2 border-foreground bg-background"
      >
        <div aria-hidden="true" className={cn("absolute inset-y-0 left-0", fill)} style={{ width: at(ageDays) }} />
        <div
          aria-hidden="true"
          className="absolute inset-y-0 border-y-2 border-r-2 border-foreground text-foreground bg-hatch"
          style={{ left: at(ageDays), width: `calc(${at(visaDays)} - ${at(ageDays)})` }}
        />
        <div aria-hidden="true" className="absolute -inset-y-2 w-1 -translate-x-1/2 bg-foreground" style={{ left: at(daysBetween(birth, turns21)) }} />
      </div>
      <div aria-hidden="true" className="relative mt-2 h-6 text-sm font-bold">
        <span className="absolute left-0">{`Age ${low}`}</span>{" "}
        <span className="absolute -translate-x-1/2" style={{ left: at(daysBetween(birth, turns21)) }}>21</span>{" "}
        <span className="absolute right-0">{high}</span>
      </div>{" "}
      <ul className="mt-3 space-y-1 text-base leading-relaxed">
        <li>
          {"Age when a visa was available: "}
          <b>{ageWords(atVisa)}</b>
        </li>{" "}
        <li>
          <span aria-hidden="true" className="mr-2 inline-block size-3 border border-foreground align-middle text-foreground bg-hatch" />
          {"Less the days the petition was pending: "}
          <b>{`${formatInt(pendingDays)} days`}</b>
        </li>{" "}
        <li>
          <span aria-hidden="true" className={cn("mr-2 inline-block size-3 border border-foreground align-middle", fill)} />
          {"CSPA age: "}
          <b>{ageWords(age)}</b>
        </li>
      </ul>
    </div>
  );
}
