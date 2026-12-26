"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRightIcon } from "@phosphor-icons/react";

import type { Id } from "@convex/_generated/dataModel";
import type { CaseRoadStepId } from "@convex/lib/road/caseRoadView";
import { KeepWhole } from "@/components/ui/keep-whole";
import { useCaseInquiries } from "@/hooks/useCaseInquiries";
import { useSavedFactUse } from "@/hooks/useSavedFactUse";
import { MY_ROAD_STEP } from "@/lib/caseInquiry";
import { OWN_ROAD_ESTIMATED_STEPS } from "@/lib/caseRoadView";
import { postedFormOf } from "@/lib/firmRoadFigures";
import { myCaseRoad, type MyRoadStep } from "@/lib/myCase/road";
import { cn } from "@/lib/utils";
import { I751WindowNote } from "./I751Note";
import { FieldEditor, Tile } from "./MyCaseDetails";
import { O1PeriodNote } from "./O1Note";
import { RoadStepEstimate } from "./RoadStepEstimate";
import { SavedFactAsk } from "./SavedFactAsk";
import { StepInquiryLines } from "./StepInquiryLines";
import { CARD_TITLE } from "@/lib/pageTitle";

const STATE: Record<MyRoadStep["state"], { words: string; cls: string }> = {
  done: { words: "Done", cls: "bg-tint" },
  now: { words: "Now", cls: "bg-foreground text-background" },
  ahead: { words: "Ahead", cls: "border-2 border-input text-muted-foreground" },
  stopped: { words: "Denied", cls: "bg-data-bad text-black" },
};

/** The estimate that dates a step the case is on: the same one the person's own page shows under it. */
const estimatedStep = (s: MyRoadStep): CaseRoadStepId | null =>
  s.state !== "now" ? null : s.key === "adjustment" ? "i485" : (OWN_ROAD_ESTIMATED_STEPS as ReadonlySet<string>).has(s.key) ? (s.key as CaseRoadStepId) : null;

/** The steps USCIS can be asked about once they run past its posted time. */
const INQUIRY_STEPS: ReadonlySet<string> = new Set(Object.values(MY_ROAD_STEP));

/**
 * A client's asylum, TPS, DACA, naturalization, O-1, OPT, I-751 or H-4 case on the managing side: its steps in order,
 * each with its receipt number and dates as tiles that open in place. The steps, their fields and their states are the
 * road a person's own case shows (src/lib/myCase/road.ts), without the questions and alerts written to the person. Beside
 * each step USCIS decides, its posted time (src/lib/firmRoadFigures.ts) and, once the account allows it, when it may be decided.
 * An I-751's 90 days to file and an O-1's period are said by the same rules as on the person's own page, the period as
 * soon as its last day is saved: the extension is due by it whether or not the visa's day was typed.
 */
export function ClientRoad({ caseId, caseData }: { caseId: Id<"cases">; caseData: Record<string, unknown> }): ReactNode {
  const [open, setOpen] = useState<string | null>(null);
  const { on: estimates, ask } = useSavedFactUse("clientEstimates");
  const road = myCaseRoad(caseData);
  // Asked once, under the first step it would say something about.
  const askAt = ask ? road.steps.find((s) => estimatedStep(s) ?? (s.state === "now" && INQUIRY_STEPS.has(s.key)))?.key : undefined;
  const inquiries = useCaseInquiries(estimates ? caseData : null);
  // One link to a form's page, at the first of its steps still to come: a second would say the same time again.
  const posted = new Map<string, { words: string; href: string; at: MyRoadStep["key"] }>();
  for (const s of road.steps) {
    const p = postedFormOf(s);
    if (p && !posted.has(p.href)) posted.set(p.href, { ...p, at: s.key });
  }
  const about = road.about.filter((f) => f.field !== "caseBasis" && f.kind !== "path");
  const field = (f: (typeof about)[number]) =>
    open === f.field ? (
      <FieldEditor key={f.field} caseId={caseId} f={f} onDone={() => setOpen(null)} />
    ) : (
      <Tile key={f.field} f={f} onOpen={() => setOpen(f.field)} short={f.kind === "date"} mono={f.kind === "number"} />
    );
  const grid = "mt-3 grid grid-cols-1 gap-2 min-[440px]:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0";
  return (
    <section aria-labelledby="client-road" className="space-y-6">
      <h2 id="client-road" className={CARD_TITLE}>
        The case, step by step
      </h2>{" "}
      {about.length > 0 ? (
        <div className="object p-4 sm:p-5">
          <h3 className="font-heading text-lg font-bold">About the client</h3>{" "}
          <div className={grid}>{about.map(field)}</div>
        </div>
      ) : null}{" "}
      <ol className="space-y-4">
        {road.steps.map((s) => {
          const form = [...posted.values()].find((p) => p.at === s.key);
          const estimated = estimates ? estimatedStep(s) : null;
          return (
            <li key={s.key} className="object p-4 sm:p-5" aria-current={s.state === "now" ? "step" : undefined}>
              <h3 className="flex flex-wrap items-center gap-3 font-heading text-lg font-bold">
                <KeepWhole>{s.title}</KeepWhole>{" "}
                <span className={cn("px-2 py-0.5 font-sans text-sm font-semibold", STATE[s.state].cls)}>{STATE[s.state].words}</span>
              </h3>{" "}
              {s.numbers.length + s.dates.length > 0 ? <div className={grid}>{[...s.numbers, ...s.dates].map(field)}</div> : null}{" "}
              {s.key === "i751Filed" && s.state === "now" ? <I751WindowNote caseData={caseData} client className="mt-3" /> : null}{" "}
              {s.key === "o1Period" ? <O1PeriodNote caseData={caseData} client className="mt-3" /> : null}{" "}
              {estimated ? <RoadStepEstimate caseData={caseData} step={estimated} client className="mt-3" /> : null}{" "}
              {askAt === s.key ? <SavedFactAsk uses={["clientEstimates"]} className="mt-3" /> : null}{" "}
              <StepInquiryLines inquiries={inquiries.filter((q) => MY_ROAD_STEP[q.step] === s.key)} whose="this" markPrivate className="mt-3" />{" "}
              {form ? (
                <Link href={form.href} className="link mt-2 inline-flex min-h-11 items-center gap-1 text-base font-semibold">
                  <KeepWhole>{form.words}</KeepWhole> <ArrowRightIcon className="size-4 shrink-0" weight="bold" aria-hidden="true" />
                </Link>
              ) : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
