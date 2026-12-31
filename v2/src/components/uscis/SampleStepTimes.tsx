import { IntentLink } from "@/components/ui/intent-link";

import { FinePrint } from "@/components/data/FinePrint";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { formatAsOf } from "@/lib/dolFormat";
import { formatInt, formatDays } from "@/lib/format";
import { windowText, type StepFigure } from "@/lib/reportedSummary";
import { STEP_FORMS, STEP_LABEL, isYoung, stepTarget, type StepTime, type StepTimesDoc } from "@/lib/uscisSteps";
import { SECTION_TITLE } from "@/lib/pageTitle";

/** "Received to biometrics", "Biometrics to a decision". */
export const measureName = (f: Pick<StepTime, "from" | "to">): string => `${STEP_LABEL[f.from]} to ${stepTarget(f.to)}`;

/** The steps in the order they happen (STEP_LABEL holds them in the road's order). */
const STEP_ORDER = Object.keys(STEP_LABEL);
const byStep = (a: StepTime, b: StepTime) => STEP_ORDER.indexOf(a.from) - STEP_ORDER.indexOf(b.from) || STEP_ORDER.indexOf(a.to) - STEP_ORDER.indexOf(b.to);

/** Each form's measures that have a figure, in the order the steps happen. */
function measured(doc: StepTimesDoc | null, forms: readonly string[]) {
  return forms
    .map((form) => ({ form, figs: doc?.figures.filter((f) => f.form === form && f.office === null && f.median !== null).sort(byStep) ?? [] }))
    .filter((g) => g.figs.length > 0);
}

/** Whether there's a step time to show for these forms: the section, and anything that folds it, is drawn only then. */
export const hasStepTimes = (doc: StepTimesDoc | null, forms: readonly string[] = STEP_FORMS): boolean => measured(doc, forms).length > 0;

/** The section's answer in one line, for its closed title: the measure with the most cases behind it. */
export function stepTimesLine(doc: StepTimesDoc | null, forms: readonly string[] = STEP_FORMS): string | undefined {
  const top = measured(doc, forms)
    .flatMap((g) => g.figs)
    .sort((a, b) => b.entered - a.entered)[0];
  return top ? `${top.form}, ${measureName(top).toLowerCase()}: half within ${formatDays(top.median ?? 0)}.` : undefined;
}

/**
 * How long each step takes, from the receipts our sample watched move (plan N27 E), beside the timelines people report:
 * each form's measures, each with its median, its likely range and the cases behind it, and the reported median for
 * the same step when there is one. Every office together; a young sample says how long it's been watched. Shows
 * nothing until a measure has a figure.
 */
export function SampleStepTimes({
  doc,
  reported = [],
  forms = STEP_FORMS,
  headingId = "sample-steps-h",
  premium = false,
}: {
  doc: StepTimesDoc | null;
  /** People's reported step figures (src/lib/db/reportedSummary.ts), matched by each measure's `reported` id. */
  reported?: readonly StepFigure[];
  forms?: readonly string[];
  headingId?: string;
  /** The form's receipts include premium cases, which are decided in weeks. */
  premium?: boolean;
}) {
  const shown = measured(doc, forms);
  if (!doc || shown.length === 0) return null;
  const byId = new Map(reported.map((s) => [s.id, s]));
  return (
    <section className="mt-12" aria-labelledby={headingId}>
      <h2 id={headingId} className={SECTION_TITLE}>
        How long each step takes, from the receipts we watch
      </h2>{" "}
      {/* A young sample's span changes how its figures read, so it stays open; how a step is timed is folded below. */}
      {isYoung(doc) ? (
        <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground">
          {`We began on ${formatAsOf(doc.since)}, so this is measured over ${formatDays(doc.days)} so far: a long step shows once enough weeks pass.`}
        </p>
      ) : null}{" "}
      {premium ? (
        <p className="mt-2 max-w-2xl text-base leading-relaxed">Premium cases count too, and they&apos;re decided far sooner than regular ones.</p>
      ) : null}{" "}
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
                    <p className="mt-1 font-heading text-2xl font-bold">{formatDays(f.median ?? 0)}</p>{" "}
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
                        {`People report ${formatDays(people.median)}, half of ${formatInt(people.n)} people, in ${windowText(people.windowDays)}.`}
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>{" "}
      <FinePrint summary="How these are counted" className="mt-4">
        <p>
          A change can take a week to show. A case
          still waiting counts as at least that long, so the slow cases count too.
        </p>
      </FinePrint>{" "}
      <p className="mt-5 max-w-2xl text-base leading-relaxed">
        {"Your own receipt's road, step by step: "}
        <IntentLink href="/uscis-case-status" className="link font-bold">
          check your receipt
        </IntentLink>
        {". The status page rarely names a case's office, so these are every office together."}
        {shown.some((g) => g.form === "I-485") ? (
          <>
            {" The "}
            {keepWhole("I-485")}
            {" figures mix employment-based and family cases."}
          </>
        ) : null}
      </p>
    </section>
  );
}
