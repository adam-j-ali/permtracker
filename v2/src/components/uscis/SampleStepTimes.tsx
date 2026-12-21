import Link from "next/link";

import { FinePrint } from "@/components/data/FinePrint";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { formatAsOf } from "@/lib/dolFormat";
import { formatInt } from "@/lib/format";
import { windowText, type StepFigure } from "@/lib/reportedSummary";
import { STEP_FORMS, STEP_LABEL, isYoung, stepTarget, type StepTime, type StepTimesDoc } from "@/lib/uscisSteps";

const days = (n: number) => `${formatInt(n)} ${n === 1 ? "day" : "days"}`;

/** "Received to biometrics", "Biometrics to a decision". */
export const measureName = (f: Pick<StepTime, "from" | "to">): string => `${STEP_LABEL[f.from]} to ${stepTarget(f.to)}`;

/**
 * How long each step takes, from the receipts our sample watched move (plan N27 E), beside the timelines people report:
 * each form's measures, each with its median, its likely range and the cases behind it, and the reported median for
 * the same step when there is one. Every office together; a step still young says how long it's been watched. Shows
 * nothing before the first night's figures.
 */
export function SampleStepTimes({
  doc,
  reported = [],
  forms = STEP_FORMS,
  headingId = "sample-steps-h",
}: {
  doc: StepTimesDoc | null;
  /** People's reported step figures (src/lib/db/reportedSummary.ts), matched by each measure's `reported` id. */
  reported?: readonly StepFigure[];
  forms?: readonly string[];
  headingId?: string;
}) {
  if (!doc) return null;
  const byId = new Map(reported.map((s) => [s.id, s]));
  const shown = forms
    .map((form) => ({ form, figs: doc.figures.filter((f) => f.form === form && f.office === null && f.median !== null) }))
    .filter((g) => g.figs.length > 0);
  return (
    <section className="mt-12" aria-labelledby={headingId}>
      <h2 id={headingId} className="font-heading text-2xl font-bold sm:text-3xl">
        How long each step takes, from the receipts we watch
      </h2>{" "}
      {/* A young sample's span changes how its figures read, so it stays open; how a step is timed is folded below. */}
      {isYoung(doc) ? (
        <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground">
          {`We began on ${formatAsOf(doc.since)}, so this is measured over ${days(doc.days)} so far: a long step shows once enough weeks pass.`}
        </p>
      ) : null}{" "}
      {shown.length === 0 ? (
        <p className="mt-4 max-w-2xl text-base leading-relaxed">
          Too few of the cases we watch have finished a step for a figure yet.
        </p>
      ) : (
        <div className="mt-5 grid grid-cols-1 gap-6">
          {shown.map(({ form, figs }) => (
            <section key={form} aria-label={`${form} step times`}>
              <h3 className="font-heading text-xl font-bold">
                <KeepWhole>{form}</KeepWhole>
              </h3>{" "}
              <ul className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0">
                {figs.map((f) => {
                  const people = f.reported ? byId.get(f.reported) : undefined;
                  return (
                    <li key={f.id} className="border-2 border-border bg-tint p-4">
                      <p className="text-sm font-semibold text-muted-foreground">{measureName(f)}</p>{" "}
                      <p className="mt-1 font-heading text-2xl font-bold">{days(f.median ?? 0)}</p>{" "}
                      <p className="mt-1 text-sm leading-relaxed">
                        {"Half within this, "}
                        {f.medianLow !== null && f.medianHigh !== null && f.medianLow !== f.medianHigh
                          ? `likely ${formatInt(f.medianLow)} to ${formatInt(f.medianHigh)} days, `
                          : ""}
                        {`from ${formatInt(f.entered)} cases we watched`}
                        {f.skipped > 0 ? ` (${formatInt(f.skipped)} more were decided without this step)` : ""}.
                      </p>{" "}
                      {people && people.median !== null ? (
                        <p className="mt-2 border-t-2 border-border pt-2 text-sm leading-relaxed">
                          {`People report ${days(people.median)}, the median of ${formatInt(people.n)} in ${windowText(people.windowDays)}.`}
                        </p>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}{" "}
      <FinePrint summary="How these are counted" className="mt-4">
        <p>
          Our sample looks again every week at each pending case it has read, so a change shows within a week. A case
          still waiting counts as at least that long, so the slow cases count too.
        </p>
      </FinePrint>{" "}
      <p className="mt-5 max-w-2xl text-base leading-relaxed">
        {"Your own receipt's road, step by step: "}
        <Link href="/uscis-case-status" className="link font-bold">
          check your receipt
        </Link>
        {". The status page rarely names a case's office, so these are every office together, and a form like "}
        {keepWhole("I-485")}
        {" mixes employment-based and family cases."}
      </p>
    </section>
  );
}
