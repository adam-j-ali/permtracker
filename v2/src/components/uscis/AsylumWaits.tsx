import type { AsylumFigures } from "@/lib/asylumFigures";
import { formatInt } from "@/lib/format";
import { longDate } from "@convex/lib/months";

/** Where the totals are drawn whole, on the I-589's page. */
export const ASYLUM_REPORTED_ID = "asylum-reports";
export const ASYLUM_REPORTED_HREF = `/uscis-processing-times/i-589#${ASYLUM_REPORTED_ID}`;

const DAYS_A_MONTH = 365.25 / 12;

/** "9 weeks", and once that's hard to picture, the months beside it: "103 weeks" and "about 24 months". */
const weeksText = (weeks: number): string => (weeks === 0 ? "Under a week" : `${formatInt(weeks)} ${weeks === 1 ? "week" : "weeks"}`);
const monthsBeside = (weeks: number): string | null => (weeks < 13 ? null : `about ${formatInt(Math.round((weeks * 7) / DAYS_A_MONTH))} months`);

/** A named row with its figure and a bar under it, the longest full width. */
export function BarRow({ name, figure, beside, width, fill }: { name: string; figure: string; beside?: string | null; width: number; fill: string }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3">
      <dt className="text-base">{name}</dt>{" "}
      <dd className="font-heading text-xl font-bold tabular-nums">{figure}</dd>{" "}
      <dd className="col-span-2">
        <span aria-hidden="true" className="mt-1 block h-3 w-full border border-input bg-card">
          <span className={`block h-full ${fill}`} style={{ width: `${width}%` }} />
        </span>{" "}
        {beside ? <span className="mt-1.5 block text-sm text-muted-foreground tabular-nums">{beside}</span> : null}
      </dd>
    </div>
  );
}

/** The interview's wait in a sentence, or null while too few people have shared both days. */
export function interviewSentence({ all }: AsylumFigures): string | null {
  const w = all.find((x) => x.id === "filedToInterview");
  return w
    ? `Half of the ${formatInt(w.people)} people here who shared both days had their asylum interview within ${weeksText(w.weeks).toLowerCase()} of filing the I-589.`
    : null;
}

/**
 * How long each asylum step took over everyone who shared it, as bars on one scale, with what the figure is under them.
 * The I-589's page and a saved asylum case's own step draw the same ones.
 */
export function AsylumWaitBars({ figures, className = "mt-4" }: { figures: AsylumFigures; className?: string }) {
  const { all, builtOn } = figures;
  if (all.length === 0) return null;
  const longest = Math.max(1, ...all.map((w) => w.weeks));
  return (
    <div className={className}>
      <dl className="max-w-2xl space-y-3">
        {all.map((w) => (
          <BarRow
            key={w.id}
            name={w.label}
            figure={weeksText(w.weeks)}
            beside={[monthsBeside(w.weeks), `${formatInt(w.people)} people`].filter(Boolean).join(", ")}
            width={(w.weeks / longest) * 100}
            fill="bg-chart-blue"
          />
        ))}
      </dl>{" "}
      <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted-foreground">
        {`The middle wait over every timeline shared since people began sharing them, so it isn't this year's pace: half took less and half took longer. Only people who've finished a step count in it, so someone still waiting may wait longer. Worked out once a week, last on ${longDate(builtOn) ?? builtOn}.`}
      </p>
    </div>
  );
}
