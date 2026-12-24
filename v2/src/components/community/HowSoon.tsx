"use client";

import Link from "next/link";
import { useState } from "react";

import { KeepWhole } from "@/components/ui/keep-whole";
import { RequestFailed } from "@/components/tools/RequestFailed";
import { ChoiceBox, TimeFrameBoxes } from "@/components/ui/time-frame";
import { usePublicQuery } from "@/hooks/usePublicQuery";
import { patchAddress, useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import { formatDays, formatInt } from "@/lib/format";
import { monthTick } from "@convex/lib/months";
import { withinRows, type StepFigure, type StepMonth } from "@/lib/reportedSummary";
import { BASIS_LABEL, parseStepAsk, STEP_CATEGORIES, STEP_FLOOR, type CountedBy, type StepBasis, type StepChoice, type StepTimes } from "@/lib/stepTimes";
import { timeFrameKey, timeFrameWords, type TimeFrame } from "@/lib/timeFrame";

type Figure = Pick<StepFigure, "n" | "median" | "p25" | "p75" | "within"> & { p90?: number | null; months?: readonly StepMonth[] };

/** The first day the picker offers: before it, almost nobody's dates are in the reports. */
/** The first day a picked frame can reach back to. */
export const EARLIEST = "2019-01-01";

/**
 * "Did anyone get it within 2 months?", for any reported step over any time frame. The page opens on its own step and
 * the standing figure, in its HTML; the boxes change the step, whose cases, the time frame and which day counts, and the
 * address keeps the pick. Every bar is a share of the same cases, the ones that finished, so it reads how soon it came
 * for the people who have it, and the line under it says who isn't counted.
 */
export function HowSoon({
  step,
  basis = "employment",
  figure,
  choices,
  today,
  keepInAddress = true,
}: {
  step: { id: string; label: string };
  basis?: StepBasis;
  /** The standing figure of that step (the last 6 months, or 12), drawn before anything is picked. */
  figure: Figure & Pick<StepFigure, "windowDays">;
  /** Every step a reader can pick; without them the standing figure shows alone. */
  choices: readonly StepChoice[] | null;
  today: string;
  /** False where the page's address belongs to something else (an article). */
  keepInAddress?: boolean;
}) {
  const standing = { step: step.id, basis, by: "finished" as CountedBy, time: { kind: "last", months: (figure.windowDays ?? 0) > 200 ? 12 : 6 } as TimeFrame };
  const params = useUrlSearchParams();
  const [own, setOwn] = useState(standing);
  const inAddress = parseStepAsk({
    step: params.get("step") ?? standing.step,
    basis: params.get("cases") ?? standing.basis,
    time: params.get("time") ?? timeFrameKey(standing.time),
    by: params.get("by") ?? standing.by,
  });
  const wanted = keepInAddress ? (inAddress ?? standing) : own;
  // Only a step this section offers: a page that offers a few never answers under its heading for another, and with
  // no list to pick from the page's own figure is all there is, whatever the address asks.
  const asked = choices?.some((c) => c.id === wanted.step) ? wanted : standing;
  const choice = choices?.find((c) => c.id === asked.step);
  // A step with one kind of case shows that kind, whatever the address or the last step asked for.
  const pick = choice && !choice.bases.includes(asked.basis) ? { ...asked, basis: choice.bases[0]! } : asked;
  const set = (next: Partial<typeof standing>) => {
    const to = { ...pick, ...next };
    if (!keepInAddress) return setOwn(to);
    const unless = (v: string, usual: string) => (v === usual ? null : v);
    patchAddress({
      step: unless(to.step, standing.step),
      cases: unless(to.basis, standing.basis),
      time: unless(timeFrameKey(to.time), timeFrameKey(standing.time)),
      by: unless(to.by, standing.by),
    });
  };
  const asStands = pick.step === standing.step && pick.basis === standing.basis && pick.by === standing.by && timeFrameKey(pick.time) === timeFrameKey(standing.time);
  const url = `/api/reported-step?${new URLSearchParams({ step: pick.step, basis: pick.basis, time: timeFrameKey(pick.time), by: pick.by })}`;
  const got = usePublicQuery<StepTimes>(asStands || !choices ? "skip" : url);
  const shown: Figure | undefined = asStands || !choices ? figure : got.data;
  const label = choice?.label ?? step.label;
  const groups = [...new Set((choices ?? []).map((c) => c.group))];

  return (
    <div className="max-w-3xl">
      {choices ? (
        <div role="group" aria-label="Pick the step and the time frame" className="mb-5 flex flex-wrap items-end gap-3">
          <label className="flex w-full min-w-0 flex-col gap-1 text-sm font-semibold">
            Step{" "}
            <select
              value={pick.step}
              onChange={(e) => set({ step: e.target.value })}
              className="min-h-11 w-full min-w-0 border-2 border-input bg-card px-2 text-base font-normal"
            >
              {groups.map((g) => (
                <optgroup key={g} label={g}>
                  {choices.filter((c) => c.group === g).map((c) => (
                    <option key={c.id} value={c.id}>{`${c.label} `}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>{" "}
          {choice && choice.bases.length > 1 ? (
            <ChoiceBox label="Category" value={pick.basis} onChange={(b) => set({ basis: b as StepBasis })}>
              {choice.bases.map((b) => (
                <option key={b} value={b}>{`${BASIS_LABEL[b]} `}</option>
              ))}
            </ChoiceBox>
          ) : null}{" "}
          <TimeFrameBoxes value={pick.time} onChange={(time) => set({ time })} today={today} earliest={EARLIEST} />{" "}
          <ChoiceBox label="Count people by" value={pick.by} onChange={(by) => set({ by: by as CountedBy })}>
            <option value="finished">{"Day finished "}</option>
            <option value="started">{"Day started "}</option>
          </ChoiceBox>
        </div>
      ) : null}{" "}
      <div aria-live="polite">
        {shown ? (
          <>
            <Answer figure={shown} label={pick.basis in STEP_CATEGORIES ? `${BASIS_LABEL[pick.basis]}, ${label}` : label} time={pick.time} by={pick.by} />{" "}
            {shown.months ? <Months months={shown.months} today={today} /> : null}
          </>
        ) : got.failed ? (
          <RequestFailed what="That time frame's figure" failure={got.failure} onRetry={got.retry} />
        ) : (
          <p className="min-h-64 text-base text-muted-foreground" role="status">
            {`Counting ${timeFrameWords(pick.time)}.`}
          </p>
        )}
      </div>{" "}
      <Link href="/uscis-case-status" className="link mt-1 inline-flex min-h-11 items-center font-bold">
        Get an email when yours changes
      </Link>
    </div>
  );
}

/** The last months one under another: how many people had it that month, and the days half of them waited. */
function Months({ months, today }: { months: readonly StepMonth[]; today: string }) {
  const most = Math.max(...months.map((m) => m.n), 1);
  if (months.filter((m) => m.median !== null).length < 2) return null;
  return (
    <>
      <p className="mt-6 font-heading text-lg font-bold leading-snug">Month by month, as people reported it</p>{" "}
      <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-3 text-base [&>*]:min-w-0">
        {months.map((m) => (
          <div key={m.month} className="col-span-3 grid grid-cols-subgrid items-center [&>*]:min-w-0">
            <dt className="whitespace-nowrap">
              {monthTick(`${m.month}-01`)}
              {m.month === today.slice(0, 7) ? <span className="block text-sm text-muted-foreground"> so far</span> : null}
            </dt>{" "}
            <dd className="contents">
              <span aria-hidden="true" className="block h-5 border border-input bg-card">
                <span className="block h-full bg-chart-blue" style={{ width: `${Math.round((m.n / most) * 1000) / 10}%` }} />
              </span>{" "}
              <span className="text-right tabular-nums">
                <span className="block font-bold">{`${formatInt(m.n)} ${m.n === 1 ? "person" : "people"}`}</span>{" "}
                <span className="block text-sm text-muted-foreground">{m.median === null ? "too few to time" : `half in ${formatDays(m.median)}`}</span>
              </span>
            </dd>{" "}
          </div>
        ))}
      </dl>
    </>
  );
}

/** The figure in a sentence, then a bar for each number of months. A handful of cases says how many, with no share. */
export function Answer({ figure, label, time, by }: { figure: Figure; label: string; time: TimeFrame; by: CountedBy }) {
  const rows = withinRows(figure);
  const when = `${by === "started" ? "started" : "finished"} ${timeFrameWords(time)}`;
  const heading = (
    <p className="font-heading text-lg font-bold leading-snug">
      <KeepWhole>{`${label}, ${when}`}</KeepWhole>
    </p>
  );
  if (rows.length === 0) {
    return (
      <>
        {heading}{" "}
        <p className="mt-2 text-lg leading-relaxed">
          {figure.n === 0
            ? "Nobody has reported one. Try a longer time frame."
            : `${formatInt(figure.n)} ${figure.n === 1 ? "person has" : "people have"} reported it. A share needs at least ${STEP_FLOOR}, so try a longer time frame.`}
        </p>
      </>
    );
  }
  // Two months is what people ask first; a slower step says six as well, and one slower than that says the year.
  const two = rows.find((r) => r.months === 2) ?? rows[rows.length - 1]!;
  const next = rows.find((r) => r.months >= 6 && r.ratio >= 0.1) ?? rows[rows.length - 1]!;
  const first = two.count === 0 ? "None" : two.count === figure.n ? `All ${formatInt(figure.n)}` : `${formatInt(two.count)} of ${formatInt(figure.n)} people (${two.share})`;
  const later =
    next.months <= two.months ? "" : next.count === 0 ? `, and none within ${next.label}` : next.count === figure.n ? `, and all of them within ${next.label}` : `, and ${formatInt(next.count)} (${next.share}) within ${next.label}`;
  return (
    <>
      {heading}{" "}
      <p className="mt-2 text-lg leading-relaxed">
        <KeepWhole>{`${first} had it within ${two.label}${later}.`}</KeepWhole>{" "}
        {figure.median !== null ? `Half had it in ${formatInt(figure.median)} days or less.` : null}
      </p>{" "}
      <dl className="mt-4 grid grid-cols-[auto_minmax(0,1fr)_auto] [&>*]:min-w-0 items-center gap-x-4 gap-y-3 text-base">
        {rows.map((r) => (
          <div key={r.months} className="col-span-3 grid grid-cols-subgrid [&>*]:min-w-0 items-center">
            <dt className="whitespace-nowrap">{`Within ${r.label}`}</dt>{" "}
            <dd className="contents">
              <span aria-hidden="true" className="block h-5 border border-input bg-card">
                <span className="block h-full bg-chart-blue" style={{ width: `${Math.round(r.ratio * 1000) / 10}%` }} />
              </span>{" "}
              <span className="text-right font-bold tabular-nums">{r.share}</span>
            </dd>{" "}
          </div>
        ))}
      </dl>{" "}
      <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
        People still waiting aren&apos;t in these shares, so your own odds of getting it that soon can be lower.
      </p>
    </>
  );
}
