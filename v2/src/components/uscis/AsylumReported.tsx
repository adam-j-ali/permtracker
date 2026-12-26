import Link from "next/link";

import { PageSection } from "@/components/data/PageSection";
import { KeepWhole } from "@/components/ui/keep-whole";
import { ScrollBox } from "@/components/ui/scroll-box";
import { ASYLUM_FIGURE_RULES, ASYLUM_WAIT_LABELS, type AsylumFigures } from "@/lib/asylumFigures";
import { formatInt } from "@/lib/format";
import { longDate } from "@convex/lib/months";
import { shareTimelineHref } from "@convex/lib/timelineShareRoads";

export const ASYLUM_REPORTED_ID = "asylum-reports";
export const ASYLUM_REPORTED_LABEL = "Each step, from people here";

const DAYS_A_MONTH = 365.25 / 12;

/** "9 weeks", and once that's hard to picture, the months beside it: "103 weeks" and "about 24 months". */
export const weeksText = (weeks: number): string => (weeks === 0 ? "Under a week" : `${formatInt(weeks)} ${weeks === 1 ? "week" : "weeks"}`);
export const monthsBeside = (weeks: number): string | null => (weeks < 13 ? null : `about ${formatInt(Math.round((weeks * 7) / DAYS_A_MONTH))} months`);

/** What the office decided, in the site's status colours, each named and counted beside its bar. */
const OUTCOMES = [
  { id: "granted", label: "Granted", fill: "bg-chart-green" },
  { id: "referred", label: "Sent to an immigration judge", fill: "bg-chart-yellow" },
  { id: "denied", label: "Denied", fill: "bg-chart-red" },
] as const;

/** A named row with its figure and a bar under it, the longest full width. */
function BarRow({ name, figure, beside, width, fill }: { name: string; figure: string; beside?: string | null; width: number; fill: string }) {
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

/**
 * What people who shared an asylum timeline add up to: how long each step took over everyone, then at each asylum office,
 * then how the cases ended. The figures and when one may show are the build's (src/lib/asylumFigures.ts): an office is its
 * medians and "5 or more people", never how many. With nothing that may show yet, it's the invitation to share alone.
 */
export function AsylumReported({ figures }: { figures: AsylumFigures | null }) {
  const share = (
    <p className="mt-6 max-w-3xl text-base leading-relaxed text-soft">
      <KeepWhole>{"Filed an I-589? "}</KeepWhole>
      <Link href={shareTimelineHref({ basis: "asylum", route: null })} className="link">
        Add your dates
      </Link>
      {". No account and no name, and your timeline is never listed: it counts only in totals."}
    </p>
  );
  if (!figures) {
    return (
      <PageSection id={ASYLUM_REPORTED_ID} title="Add your asylum dates">
        {share}
      </PageSection>
    );
  }
  const { all, offices, outcomes } = figures;
  const longest = Math.max(1, ...all.map((w) => w.weeks));
  const most = outcomes ? Math.max(outcomes.granted, outcomes.referred, outcomes.denied) : 1;
  const columns = ASYLUM_WAIT_LABELS.filter((w) => offices.some((o) => o.waits[w.id] !== undefined));
  const interview = all.find((w) => w.id === "filedToInterview");
  return (
    <PageSection id={ASYLUM_REPORTED_ID} title="How long each asylum step took">
      {interview ? (
        <p className="mt-3 max-w-3xl text-base leading-relaxed text-soft" data-answer="">
          <KeepWhole>
            {`Half of the ${formatInt(interview.people)} people here who shared both days had their asylum interview within ${weeksText(interview.weeks).toLowerCase()} of filing the I-589.`}
          </KeepWhole>
        </p>
      ) : null}{" "}
      {all.length > 0 ? (
        <>
          <dl className="mt-4 max-w-2xl space-y-3">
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
            {`The middle wait over every timeline shared since people began sharing them, so it isn't this year's pace: half took less and half took longer. Only people who've finished a step count in it, so someone still waiting may wait longer. Worked out once a week, last on ${longDate(figures.builtOn) ?? figures.builtOn}.`}
          </p>
        </>
      ) : null}{" "}
      {offices.length > 0 ? (
        <>
          <h3 id="asylum-each-office" className="mt-8 font-heading text-lg font-bold">
            At each asylum office
          </h3>{" "}
          <p className="mt-1 max-w-3xl text-base leading-relaxed text-soft">
            {`The middle wait in weeks, each from ${ASYLUM_FIGURE_RULES.minPeople} or more people. A dash means fewer have shared that step.`}
          </p>{" "}
          <ScrollBox cue label="The middle wait at each asylum office" className="mt-3 max-w-3xl">
            <table className="w-full border-collapse text-sm sm:text-base" aria-labelledby="asylum-each-office">
              <thead>
                <tr className="border-b-2 border-border text-left">
                  <th scope="col" className="py-2 pr-2 sm:px-3">Office{" "}</th>
                  {columns.map((c) => (
                    <th key={c.id} scope="col" className="px-2 py-2 text-right sm:px-3">{c.label}{" "}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {offices.map((o) => (
                  <tr key={o.id} className="border-b border-border">
                    <th scope="row" className="py-3 pr-2 text-left font-semibold whitespace-nowrap sm:px-3">{o.name}{" "}</th>
                    {columns.map((c) => {
                      const weeks = o.waits[c.id];
                      return (
                        <td key={c.id} className="px-2 py-3 text-right tabular-nums sm:px-3">
                          {weeks === undefined ? (
                            <>
                              <span aria-hidden="true">-</span>{" "}
                              <span className="sr-only">Too few people</span>
                            </>
                          ) : (
                            formatInt(weeks)
                          )}{" "}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollBox>
        </>
      ) : null}{" "}
      {outcomes ? (
        <>
          <h3 className="mt-8 font-heading text-lg font-bold">How the shared cases ended</h3>{" "}
          <p className="mt-1 max-w-3xl text-base leading-relaxed text-soft">
            {`${formatInt(outcomes.total)} decisions at all asylum offices together, as of ${longDate(outcomes.asOf) ?? outcomes.asOf}. These are the people who chose to share, so they don't say how often asylum is granted.`}
          </p>{" "}
          <dl className="mt-4 max-w-2xl space-y-3">
            {OUTCOMES.map((o) => (
              <BarRow key={o.id} name={o.label} figure={formatInt(outcomes[o.id])} width={(outcomes[o.id] / Math.max(1, most)) * 100} fill={o.fill} />
            ))}
          </dl>
        </>
      ) : null}{" "}
      {share}
    </PageSection>
  );
}
