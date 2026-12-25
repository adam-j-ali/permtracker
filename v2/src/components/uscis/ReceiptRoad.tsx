import { keepWhole } from "@/components/ui/keep-whole";
import { RoadTimeline } from "@/components/uscis/RoadTimeline";
import { formatAsOf } from "@/lib/dolFormat";
import { formatDays, formatInt } from "@/lib/format";
import { roadSpan, roadStops } from "@/lib/receiptStages";
import { FINAL_STEPS, isYoung, nextSteps, stepTarget, type Road, type StepTimesDoc } from "@/lib/uscisSteps";
import { daysBetween } from "@convex/lib/time";

/**
 * A receipt's timeline on its lookup (plan N27 E): every status we saw and the stops its form usually still has, on one
 * line with the days between (RoadTimeline), then how long the next step usually takes for this form, from the receipts
 * the sample watched move, with its count and range. One part for every place a receipt is shown; nothing here says more
 * than the sample saw.
 */
export function ReceiptRoad({
  road,
  form,
  source,
  steps,
  month = null,
  title = "This receipt's timeline",
  headingAs: H = "h2",
}: {
  road: Road;
  form: string | null;
  source: "history" | "moves";
  steps: StepTimesDoc | null;
  /** The month it was filed, read from the numbers around it, for a receipt whose received day we never saw. */
  month?: string | null;
  title?: string;
  /** The heading's level where the timeline sits inside another section (the account reader's cases). */
  headingAs?: "h2" | "h3" | "h4";
}) {
  const last = road.steps[road.steps.length - 1];
  if (!last) return null;
  const open = !FINAL_STEPS.has(last.step);
  const at = open ? (road.steps.some((s) => s.step !== "received" && s.step !== "processing" && s.step !== "other") ? last.step : "received") : null;
  // Measured from the day a case was received, over the weeks we've watched: it says nothing to one filed long before.
  const filed = road.receivedOn ?? (month ? `${month}-15` : null);
  const longPast = at === "received" && filed && road.lastSeen && steps ? daysBetween(filed, road.lastSeen) > steps.days : false;
  const coming = at && !longPast ? nextSteps(steps, form, at).slice(0, 2) : [];
  const span = roadSpan(road, month);

  return (
    <section aria-label={title} className={H === "h2" ? "object mt-8 p-5 sm:p-6" : "mt-3 border-2 border-border p-4"}>
      <H className={H === "h2" ? "font-heading text-2xl font-bold" : "font-heading text-lg font-bold"}>{title}</H>{" "}
      {span ? <p className="mt-1 text-base text-muted-foreground">{span}</p> : null} <RoadTimeline stops={roadStops(road, form, month)} />{" "}
      {coming.map((f) => (
        <p key={f.id} className="mt-3 max-w-2xl text-base leading-relaxed">
          {"Half of the "}
          {keepWhole(f.form)}
          {` cases we watched reached ${stepTarget(f.to)} within ${formatDays(f.median ?? 0)}`}
          {f.from === "received" ? " of being received" : ` of ${stepTarget(f.from)}`}
          {f.medianLow !== null && f.medianHigh !== null && f.medianLow !== f.medianHigh
            ? ` (likely ${formatInt(f.medianLow)} to ${formatInt(f.medianHigh)} days)`
            : ""}
          {`, from ${formatInt(f.entered)} cases. `}
        </p>
      ))}{" "}
      {steps && coming.length > 0 && isYoung(steps) ? (
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
          {`Measured over ${formatDays(steps.days)} so far, since ${formatAsOf(steps.since)}. A long step shows once enough weeks pass.`}
        </p>
      ) : null}{" "}
      <p className="mt-4 text-sm text-muted-foreground">
        {source === "history" ? "Every status we've seen on this receipt." : "Every change we've seen on this receipt. We look again every week."}
      </p>
    </section>
  );
}
