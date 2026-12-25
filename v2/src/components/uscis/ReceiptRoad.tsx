import Link from "next/link";

import { FoldCaret } from "@/components/data/Fold";
import { keepWhole } from "@/components/ui/keep-whole";
import { formatAsOf } from "@/lib/dolFormat";
import { formatInt, formatDays } from "@/lib/format";
import { CASE_STATUS_FILL } from "@/lib/statusTone";
import { cardMeans, stepName, stopsAhead } from "@/lib/receiptStages";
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

/** Where the site's own list explains a status in full. */
function MoreLink({ href }: { href: string }) {
  return (
    <Link href={href} className="inline-flex min-h-11 items-center text-base font-semibold underline underline-offset-4">
      More on this status
    </Link>
  );
}

/** An earlier status opened: USCIS's own words for it, what they mean and how long after filing it came. */
function StepDetail({ step }: { step: RoadStep }) {
  const meaning = meaningOf(step.status);
  const says = cardMeans(step.step, step.status) ?? meaning?.means;
  return (
    <div className="max-w-2xl pb-3 pl-6 text-base leading-relaxed">
      <p className="font-semibold">{keepWhole(step.status)}</p> {says ? <p>{says}</p> : null}{" "}
      {sinceReceived(step) ? <p>{`${sinceReceived(step)}.`}</p> : null} {meaning ? <MoreLink href={meaning.href} /> : null}
    </div>
  );
}

const sinceReceived = (s: RoadStep): string | null =>
  s.afterDays !== null && s.afterDays > 0 ? `${s.exact ? "" : "About "}${formatDays(s.afterDays)} after USCIS received it` : null;

/**
 * A receipt's road on its lookup (plan N27 E, G's "your road"): what it's at now on top, in the status's colour, with
 * what that means and what usually comes next for this form (from the receipts the sample watched move, with its count
 * and range); then every earlier status our sample saw, newest first, one quiet line each that opens to its meaning.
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
  if (!last) return null;
  const open = !FINAL_STEPS.has(last.step);
  const at = open ? (road.steps.some((s) => s.step !== "received" && s.step !== "processing" && s.step !== "other") ? last.step : "received") : null;
  const coming = at ? nextSteps(steps, form, at).slice(0, 2) : [];
  const lasted = open && last.on && road.lastSeen ? daysBetween(last.on, road.lastSeen) : null;
  const ahead = stopsAhead(road, form);
  const nowMeaning = meaningOf(last.status);
  const nowSays = cardMeans(last.step, last.status) ?? nowMeaning?.next ?? null;
  const before = road.steps.slice(0, -1).map((s, i) => ({ step: s, before: road.steps[i - 1] })).reverse();
  const received = road.receivedOn && !road.steps.some((s) => s.step === "received") ? road.receivedOn : null;

  return (
    <section aria-label={title} className={H === "h2" ? "object mt-8 p-5 sm:p-6" : "mt-3 border-2 border-border p-4"}>
      <H className={H === "h2" ? "font-heading text-2xl font-bold" : "font-heading text-lg font-bold"}>{title}</H>{" "}
      <div className={`mt-4 p-4 sm:p-5 ${CASE_STATUS_FILL[SAMPLE_GROUP_TINT[last.grp] ?? "flat"]}`}>
        <p className="font-heading text-2xl font-bold leading-tight sm:text-3xl">{stepName(last.step, last.status)}</p>{" "}
        <p className="mt-1 text-base">{whenLine(last, road.steps[road.steps.length - 2])}</p>{" "}
        {lasted !== null && lasted > 0 ? (
          <p className="text-base">{`At this step for ${last.exact ? "" : "about "}${formatDays(lasted)} by our last check`}</p>
        ) : null}{" "}
        {sinceReceived(last) ? <p className="text-base">{sinceReceived(last)}</p> : null}{" "}
        {nowSays ? <p className="mt-3 max-w-2xl text-base leading-relaxed">{nowSays}</p> : null}{" "}
        {nowMeaning ? <MoreLink href={nowMeaning.href} /> : null}
      </div>{" "}
      {open && ahead.length > 0 ? (
        <div className="mt-5 max-w-2xl">
          <p className="text-base font-bold">{`Still to come: ${ahead.map((s, i) => (i === 0 ? s : i === ahead.length - 1 ? ` and ${s}` : `, ${s}`)).join("")}`}</p>{" "}
          {coming.map((f) => (
            <p key={f.id} className="mt-1 text-base leading-relaxed">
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
          ) : null}
        </div>
      ) : null}{" "}
      {before.length > 0 || received ? (
        <>
          <p className="mt-6 text-base font-bold">Before that</p>{" "}
          <ol className="mt-1 max-w-3xl divide-y divide-border/25">
            {before.map(({ step: s, before: b }, i) => (
              <li key={`${s.status}-${i}`}>
                <details className="group/fold">
                  <summary className="flex min-h-14 cursor-pointer items-center gap-3 py-2">
                    <span aria-hidden="true" className={`size-3 shrink-0 rounded-full border border-foreground ${CASE_STATUS_FILL[SAMPLE_GROUP_TINT[s.grp] ?? "flat"]}`} />
                    <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-4">
                      <span className="text-base font-semibold">{stepName(s.step, s.status)}</span>{" "}
                      <span className="text-sm tabular-nums text-muted-foreground">{whenLine(s, b)}</span>
                    </span>{" "}
                    <FoldCaret />
                  </summary>
                  <StepDetail step={s} />
                </details>{" "}
              </li>
            ))}
            {received ? (
              <li className="flex min-h-14 items-center gap-3 py-2">
                <span aria-hidden="true" className="size-3 shrink-0 rounded-full border border-foreground bg-background" />
                <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-4 pr-8">
                  <span className="text-base font-semibold">Received</span>{" "}
                  <span className="text-sm tabular-nums text-muted-foreground">{formatAsOf(received)}</span>
                </span>{" "}
              </li>
            ) : null}
          </ol>
        </>
      ) : null}{" "}
      <p className="mt-4 text-sm text-muted-foreground">
        {source === "history" ? "Every status we've seen on this receipt." : "Every change we've seen on this receipt. We look again every week."}
      </p>
    </section>
  );
}
