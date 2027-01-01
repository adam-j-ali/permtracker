"use client";

import { useId, useState, type ReactNode } from "react";
import { useMutation } from "convex/react";

import { api } from "@convex/_generated/api";
import { cleanValue } from "@/components/cases/detail/CaseField";
import { DateInput } from "@/components/forms/DateInput";
import { useHomeFigures } from "@/components/greenCard/HomeFiguresProvider";
import { RoadStations } from "@/components/greenCard/JourneyMap";
import { GoalPicker } from "@/components/onboarding/GoalPicker";
import { BoldPicture, pictureGround } from "@/components/ui/bold-picture";
import { Button } from "@/components/ui/button";
import { ChoiceRow } from "@/components/ui/choice-row";
import { KeepWhole } from "@/components/ui/keep-whole";
import { useReaderDay } from "@/components/app/FirstReads";
import { analytics } from "@/lib/analytics";
import { caseRoadView } from "@/lib/caseRoadView";
import { plainError } from "@/lib/caseWriteErrors";
import { stepPicture } from "@/lib/dayPictures";
import { upperFirst } from "@convex/lib/format";
import type { Goal } from "@/lib/myCase/goals";
import { CARD_TITLE } from "@/lib/pageTitle";

type Kind = "employment" | "family";
type Asked = { field: string; label: string };

/** The one day that puts a case on each step (caseRoadView places it from that day alone), and the words that ask for it. */
const STEP_DAY: Readonly<Record<string, Asked | Record<Kind, Asked>>> = {
  pwd: { field: "pwdFilingDate", label: "Day the wage request was filed" },
  recruitment: { field: "jobOrderStartDate", label: "Day the job order started" },
  perm: { field: "eta9089FilingDate", label: "Day the PERM was filed" },
  i130: { field: "i130FilingDate", label: "Day the I-130 was filed" },
  i140: { field: "i140FilingDate", label: "Day the I-140 was filed" },
  visa: {
    employment: { field: "i140ApprovalDate", label: "Day the I-140 was approved" },
    family: { field: "i130ApprovalDate", label: "Day the I-130 was approved" },
  },
  i485: { field: "i485FilingDate", label: "Day the I-485 was filed" },
  card: { field: "i485ApprovalDate", label: "Day the green card was approved" },
};
const dayFor = (step: string, kind: Kind): Asked => {
  const d = STEP_DAY[step]!;
  return "field" in d ? (d as Asked) : (d as Record<Kind, Asked>)[kind];
};

/** What a step is, where nothing measured says where it stands today. */
const ABOUT: Readonly<Record<string, string>> = {
  recruitment: "The job is advertised, then 30 days pass before the PERM is filed.",
  i130: "USCIS checks the family tie first, and the filing day keeps your place in line.",
  visa: "Your priority date waits for the visa bulletin to reach that day.",
  card: "Every step is done, and citizenship comes next.",
};

const STARTS: Readonly<Record<Kind, string>> = { employment: "perm", family: "i130" };
/** The roads the drawing above already covers. */
const DRAWN_GOALS: ReadonlySet<Goal> = new Set<Goal>(["perm", "family", "other"]);

/**
 * The way in with no number: the road itself, to tap. The step picked turns lime with the ones before it ticked, its
 * picture and where it stands today come up under it, and one day fills the road in where the person is (every other
 * kind of case is a tap away). It's the drawing their own case takes on this page once it's added.
 */
export function StartAtStep({ onAdded, onNeedsNumber }: { onAdded?: (message: string) => void; /** A road that starts from its number alone (an H-1B): the box above takes it. */ onNeedsNumber: (hint: string) => void }): ReactNode {
  const start = useMutation(api.myRoad.start);
  const update = useMutation(api.cases.update);
  const standing = useHomeFigures()?.plan?.standing;
  const today = useReaderDay();
  const id = useId();
  const [kind, setKind] = useState<Kind | "else">("employment");
  const [at, setAt] = useState(STARTS.employment);
  const [day, setDay] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const road = kind === "else" ? [] : caseRoadView({ caseBasis: kind } as never);
  const here = Math.max(0, road.findIndex((s) => s.id === at));
  const steps = road.map((s, i) => ({ key: s.id, name: s.name, state: i < here ? ("done" as const) : i === here ? ("now" as const) : ("ahead" as const) }));
  const step = steps[here];
  const asked = kind !== "else" && step ? dayFor(step.key, kind) : null;
  const now = step ? ((kind === "employment" || step.key === "i485" ? (standing as Record<string, string | undefined> | undefined)?.[step.key] : undefined)?.replace(/^Now: /, "") ?? null) : null;
  const next = steps[here + 1];

  const pick = (key: string) => {
    setAt(key);
    setDay("");
    setProblem(null);
  };
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (kind === "else" || !asked) return;
    const clean = cleanValue({ field: asked.field as never, kind: "date" }, day);
    if (!clean.ok || clean.value > today) {
      setProblem(clean.ok ? "Pick today or an earlier day." : "Pick the day first.");
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const { caseId } = await start({ basis: kind });
      await update({ id: caseId, [asked.field]: clean.value } as Parameters<typeof update>[0]);
      analytics.capture("road_started_from_dates", { step: at });
      onAdded?.("Your road is in. Add your number any time, and we'll email you when the case moves.");
    } catch (error) {
      setProblem(plainError(error, "That couldn't be saved just now. Try again in a minute."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby={`${id}-h`} className="object overflow-clip">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 pt-5 sm:px-6 sm:pt-6">
        <h2 id={`${id}-h`} className={CARD_TITLE}>
          {kind === "else" ? "No number? Pick what you're waiting on" : "No number? Tap the step you're at"}
        </h2>{" "}
        <ChoiceRow
          label="The kind of case"
          hideLabel
          options={[
            { value: "employment", label: "Through a job" },
            { value: "family", label: "Through family" },
            { value: "else", label: "Something else" },
          ]}
          value={kind}
          onChange={(k) => {
            setKind(k);
            pick(k === "else" ? "" : STARTS[k]);
          }}
        />
      </div>{" "}
      {kind === "else" ? (
        <GoalPicker
          className="p-4 sm:p-6"
          without={DRAWN_GOALS}
          onPicked={(goal) => {
            if (goal === "h1b") onNeedsNumber("Type your LCA number (I-200-…) or your I-129 receipt, and your H-1B fills in.");
          }}
        />
      ) : (
        <>
          <RoadStations steps={steps} label="The road, step by step" onPick={pick} className="mt-4 px-2 pb-5 sm:px-6" />{" "}
          {step && asked ? (
            <div
              className="grid grid-cols-[6.5rem_minmax(0,1fr)] [&>*]:min-w-0 border-t-2 border-foreground bg-(--ground) dark:bg-(--ground-dark) sm:grid-cols-[11rem_minmax(0,1fr)] lg:grid-cols-[13rem_minmax(0,1fr)_minmax(0,22rem)]"
              style={pictureGround(stepPicture(step))}
            >
              <span className="flex items-center p-3 sm:p-5">
                <BoldPicture key={step.key} name={stepPicture(step)} className="w-full" />
              </span>{" "}
              <div className="min-w-0 self-center py-4 pr-4 sm:py-6 sm:pr-6" aria-live="polite">
                <p className="font-heading text-2xl font-bold leading-tight sm:text-3xl">
                  <KeepWhole>{step.name}</KeepWhole>
                </p>{" "}
                <p className="mt-2 text-base leading-snug">
                  <KeepWhole>{now ? `${upperFirst(now)}.` : (ABOUT[step.key] ?? "")}</KeepWhole>
                </p>{" "}
                {next ? (
                  <p className="mt-2 text-base leading-snug">
                    <span className="text-soft">Next:</span>{" "}
                    <span className="font-semibold">
                      <KeepWhole>{next.name}</KeepWhole>
                    </span>
                  </p>
                ) : null}
              </div>{" "}
              <form
                onSubmit={(e) => void add(e)}
                className="col-span-full flex flex-col justify-center border-t-2 border-foreground bg-card p-4 sm:p-6 lg:col-span-1 lg:border-l-2 lg:border-t-0"
              >
                <label htmlFor={`${id}-day`} className="text-base font-semibold">
                  <KeepWhole>{asked.label}</KeepWhole>
                </label>{" "}
                <div className="mt-2 flex flex-col gap-3 sm:flex-row lg:flex-col [&>*]:min-w-0">
                  <div className="flex-1">
                    <DateInput id={`${id}-day`} value={day} maxDate={today} error={problem !== null} aria-describedby={`${id}-problem`} onChange={(e) => setDay(e.target.value)} onClear={() => setDay("")} />
                  </div>{" "}
                  <Button type="submit" variant="outline" loading={busy} className="min-h-11">
                    Start my road here
                  </Button>
                </div>{" "}
                <p id={`${id}-problem`} role="status" className={problem ? "mt-2 text-sm font-semibold text-data-warn-ink" : "sr-only"}>
                  {problem ?? ""}
                </p>
              </form>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
