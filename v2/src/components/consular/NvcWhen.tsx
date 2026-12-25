"use client";

import { useId, useState } from "react";
import { CalendarCheckIcon, HourglassMediumIcon } from "@phosphor-icons/react";

import { DateInput } from "@/components/forms/DateInput";
import { Label } from "@/components/ui/label";
import { ChoiceRow } from "@/components/ui/choice-row";
import { keepWhole } from "@/components/ui/keep-whole";
import type { NvcReading } from "@/lib/nvcTimes";
import { NVC_STEPS, nvcReaches, nvcStepsIn, type NvcStepKey } from "@/lib/nvcTimes";
import { readerToday } from "@/lib/readerToday";
import { cn } from "@/lib/utils";
import { longDate } from "@convex/lib/months";

const day = (iso: string) => longDate(iso) ?? iso;

/**
 * "When will the National Visa Center reach mine?" Pick the step and the day yours was sent; the answer is a day, from
 * State's newest weekly page. Until a day is typed it answers for one sent on the day of that page, so the box never
 * opens empty. Nothing typed here is saved or sent.
 */
export function NvcWhen({ readings }: { readings: readonly NvcReading[] }) {
  const id = useId();
  const newest = readings[0]!;
  const steps = nvcStepsIn(newest);
  const [picked, setPicked] = useState<NvcStepKey>(steps.some((s) => s.key === "documents") ? "documents" : (steps[0]?.key ?? "cases"));
  const [sent, setSent] = useState("");
  const step = NVC_STEPS.find((s) => s.key === picked)!;
  const today = readerToday();
  const at = sent || newest.asOf;
  const answer = /^\d{4}-\d{2}-\d{2}$/.test(at) && (!sent || sent <= today) ? nvcReaches(step, at, readings) : null;
  const Icon = answer?.reached ? CalendarCheckIcon : HourglassMediumIcon;
  return (
    <div className="object grid grid-cols-1 gap-6 p-5 sm:p-6 lg:grid-cols-2 [&>*]:min-w-0">
      <div>
        <ChoiceRow label="What are you waiting on?" options={steps.map((s) => ({ value: s.key, label: s.name }))} value={picked} onChange={setPicked} />{" "}
        <div className="mt-4 max-w-xs">
          <Label htmlFor={`${id}-sent`}>{keepWhole(step.yours)}</Label>
          <DateInput id={`${id}-sent`} value={sent} maxDate={today} onChange={(e) => setSent(e.target.value)} className="mt-1.5" />
        </div>
      </div>{" "}
      <div
        role="status"
        className={cn("flex min-h-36 items-center gap-4 border-2 border-foreground p-4", answer ? (answer.reached ? "bg-soft-good" : "bg-soft-warn") : "border-dashed border-border")}
      >
        <Icon weight="fill" aria-hidden="true" className="size-10 shrink-0" />{" "}
        {!answer ? (
          <p className="min-w-0 text-base text-soft">
            {sent > today ? "Pick a day that has already come." : "Add the day and you'll see about when NVC should reach it."}
          </p>
        ) : answer.reached ? (
          <div className="min-w-0">
            <p className="font-heading text-2xl font-bold">NVC has reached that day</p>{" "}
            <p className="mt-1 text-base">
              {`On ${day(newest.asOf)} it was at ${day(answer.through)}. If you've heard nothing, sign in to CEAC, where the answer is posted.`}
            </p>
          </div>
        ) : (
          <div className="min-w-0">
            {sent ? null : <p className="text-base font-semibold">{`If yours went in on ${day(at)}:`}</p>}{" "}
            <p className="font-heading text-2xl font-bold">{`About ${day(answer.on)}`}</p>{" "}
            <p className="mt-1 text-base">
              {answer.from === answer.to
                ? "At this week's pace, an estimate."
                : `An estimate at this week's pace. The last three months' quickest and slowest weeks give ${day(answer.from)} to ${day(answer.to)}.`}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
