import Link from "next/link";

import { FoldCaret } from "@/components/data/Fold";
import { keepWhole } from "@/components/ui/keep-whole";
import { ReceiptStages } from "@/components/uscis/ReceiptStages";
import { formatAsOf } from "@/lib/dolFormat";
import { formatInt, formatDays } from "@/lib/format";
import { CASE_STATUS_FILL } from "@/lib/statusTone";
import { receiptLine, stepName } from "@/lib/receiptStages";
import { USCIS_STATUS_GROUPS, statusAnchor, uscisStatusTitle, whatToDo } from "@/lib/uscis/statusGroups";
import { SAMPLE_GROUP_TINT } from "@/lib/uscisSample";
import { daysBetween } from "@convex/lib/time";
import {
  FINAL_STEPS,
  isYoung,
  nextSteps,
  stepTarget,
  type Road,
  type RoadStep,
  type StepTimesDoc,
} from "@/lib/uscisSteps";

/** What a status means and what to do about it, from the site's own list; null for wording it doesn't hold. */
function meaningOf(status: string): { means: string; next: string; href: string } | null {
  const title = uscisStatusTitle(status);
  const group = title ? USCIS_STATUS_GROUPS.find((g) => g.titles.includes(title)) : undefined;
  if (!title || !group) return null;
  return { means: group.means, next: whatToDo(title) ?? group.next, href: `/uscis-case-statuses#${statusAnchor(title)}` };
}

/** When a step began, in words: USCIS's own day, the stretch between our two looks, or the days we saw it. */
function whenLine(s: RoadStep, before: RoadStep | undefined): string {
  if (s.on && s.exact) return formatAsOf(s.on) ?? s.on;
  if (s.on && before?.lastSeen && s.firstSeen) {
    return `Between our checks on ${formatAsOf(before.lastSeen)} and ${formatAsOf(s.firstSeen)}`;
  }
  if (s.firstSeen && s.lastSeen && s.firstSeen !== s.lastSeen) {
    return `Seen from ${formatAsOf(s.firstSeen)} to ${formatAsOf(s.lastSeen)}`;
  }
  if (s.firstSeen) return `First seen ${formatAsOf(s.firstSeen)}`;
  if (s.lastSeen) return `Seen until ${formatAsOf(s.lastSeen)}`;
  return "Before the change below";
}

/**
 * A receipt's road on its lookup (plan N27 E, G's "your road"): each status our sample saw it hold, in order, as a
 * line in the status colours, each with its day, how long after USCIS received the case and what the status means,
 * folded, under where the case stands now and the pictures of its form's stops (ReceiptStages); then, dimmed, how
 * long the next step usually takes for this form, from the receipts the sample watched move, with its count and range.
 * One part for every place a receipt is shown; nothing here says more than the sample saw.
 */
export function ReceiptRoad({
  road,
  form,
  source,
  steps,
  title = "This receipt's road",
  headingAs: H = "h2",
}: {
  road: Road;
  form: string | null;
  source: "history" | "moves";
  steps: StepTimesDoc | null;
  title?: string;
  /** The heading's level where the road sits inside another section (the account reader's cases). */
  headingAs?: "h2" | "h3" | "h4";
}) {
  const last = road.steps[road.steps.length - 1];
  const line = receiptLine(road, form);
  const open = last && !FINAL_STEPS.has(last.step);
  const at = open ? (road.steps.some((s) => s.step !== "received" && s.step !== "processing" && s.step !== "other") ? last.step : "received") : null;
  const coming = at ? nextSteps(steps, form, at).slice(0, 2) : [];
  const lasted = open && last.on && road.lastSeen ? daysBetween(last.on, road.lastSeen) : null;

  return (
    <section aria-label={title} className={H === "h2" ? "object mt-8 p-5 sm:p-6" : "mt-3 border-2 border-border p-4"}>
      <H className={H === "h2" ? "font-heading text-2xl font-bold" : "font-heading text-lg font-bold"}>{title}</H>{" "}
      <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">
        {source === "history"
          ? "Every status we've seen on this receipt."
          : "Every change we've seen on this receipt. We look again every week."}
      </p>{" "}
      {line ? <ReceiptStages line={line} className="mt-4" /> : null}{" "}
      <ol className="mt-7 grid max-w-3xl grid-cols-1">
        {road.steps.map((s, i) => {
          const meaning = meaningOf(s.status);
          const tint = SAMPLE_GROUP_TINT[s.grp] ?? "flat";
          const more = i < road.steps.length - 1 || coming.length > 0;
          return (
            <li key={`${s.status}-${i}`} className="grid grid-cols-[1.75rem_1fr] gap-3 [&>*]:min-w-0">
              <span aria-hidden="true" className="flex flex-col items-center">
                <span className={`mt-0.5 h-6 w-6 shrink-0 border-2 border-foreground ${CASE_STATUS_FILL[tint]}`} />
                {more ? <span className="w-0.5 flex-1 bg-foreground" /> : null}
              </span>
              <div className="pb-4">
                <p className="flex flex-wrap items-baseline justify-between gap-x-4">
                  <span className="text-base font-bold">{stepName(s.step, s.status)}</span>{" "}
                  <span className="text-sm tabular-nums">{whenLine(s, road.steps[i - 1])}</span>
                </p>{" "}
                {meaning ? (
                  <details className="group/fold">
                    <summary className="flex min-h-11 cursor-pointer items-center gap-1.5 text-sm leading-snug underline decoration-1 underline-offset-4">
                      <span>{keepWhole(s.status)}</span>{" "}
                      <FoldCaret />
                    </summary>
                    <p className="pb-2 text-base leading-relaxed">
                      {`${meaning.means} ${meaning.next} `}
                      <Link href={meaning.href} className="font-bold underline underline-offset-2 hover:text-primary">
                        More on this status
                      </Link>
                    </p>
                  </details>
                ) : (
                  <p className="text-sm leading-relaxed text-muted-foreground">{keepWhole(s.status)}</p>
                )}{" "}
                {s.afterDays !== null && s.afterDays > 0 ? (
                  <p className="mt-1 inline-block border-2 border-foreground bg-tint px-2 py-0.5 text-sm font-bold">
                    {s.exact ? "" : "About "}
                    {formatDays(s.afterDays)} after USCIS received it
                  </p>
                ) : null}
                {i === road.steps.length - 1 && lasted !== null && lasted > 0 ? (
                  <p className="mt-1 text-sm font-semibold">
                    {`At this step for ${s.exact ? "" : "about "}${formatDays(lasted)} by our last check`}
                  </p>
                ) : null}
              </div>
            </li>
          );
        })}
        {coming.map((f) => (
          <li key={f.id} className="grid grid-cols-[1.75rem_1fr] gap-3 [&>*]:min-w-0">
            <span aria-hidden="true" className="flex flex-col items-center">
              <span className="mt-0.5 h-6 w-6 shrink-0 border-2 border-dashed border-foreground bg-background" />
            </span>
            <div className="pb-5">
              <p className="text-base font-bold text-muted-foreground">
                Next, usually: {stepTarget(f.to)}
              </p>{" "}
              <p className="text-sm leading-relaxed">
                {"Half of the "}
                {keepWhole(f.form)}
                {` cases we watched reached ${stepTarget(f.to)} within ${formatDays(f.median ?? 0)}`}
                {f.from === "received" ? " of being received" : ` of ${stepTarget(f.from)}`}
                {f.medianLow !== null && f.medianHigh !== null && f.medianLow !== f.medianHigh
                  ? ` (likely ${formatInt(f.medianLow)} to ${formatInt(f.medianHigh)} days)`
                  : ""}
                {`, from ${formatInt(f.entered)} cases.`}
              </p>
            </div>
          </li>
        ))}
      </ol>{" "}
      {steps && coming.length > 0 && isYoung(steps) ? (
        <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          {`We began looking at each case every week on ${formatAsOf(steps.since)}, so the step times are measured over ${formatDays(steps.days)} so far. A long step shows once enough weeks pass.`}
        </p>
      ) : null}{" "}
      <p className="mt-2 text-sm">
        <Link href="/uscis-case-statuses" className="inline-flex min-h-[44px] items-center font-bold underline underline-offset-2 hover:text-primary">
          What each status means
        </Link>
      </p>
    </section>
  );
}
