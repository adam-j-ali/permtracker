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
import { myTimeline } from "@/lib/myCase/timeline";
import { readerToday } from "@/lib/readerToday";
import { plainLegs } from "@/components/timeline/useRoadLegs";
import { I751WindowNote } from "./I751Note";
import { Facts } from "./CaseField";
import { CaseStep } from "./CaseStep";
import type { CaseDetailData } from "./case-detail-types";
import { CourtHearingsCard } from "./CourtHearingsCard";
import { O1PeriodNote } from "./O1Note";
import { AsylumStepWaits } from "./AsylumStepWaits";
import { RoadStepEstimate } from "./RoadStepEstimate";
import { myStepAnchor } from "@/lib/cases/stepLink";
import { caseRoadOf } from "@/lib/perm";
import { WorkPermitCounts } from "./WorkPermitCounts";
import { SavedFactAsk } from "./SavedFactAsk";
import { StepInquiryLines } from "./StepInquiryLines";
import { CARD_TITLE } from "@/lib/pageTitle";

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
 * An asylum claim the asylum office still has shows how long each step took for the people who shared theirs.
 * An I-751's 90 days to file and an O-1's period are said by the same rules as on the person's own page, the period as
 * soon as its last day is saved: the extension is due by it whether or not the visa's day was typed. The immigration
 * court, once the case has one, comes after the steps: these kinds have no Green card tab, where the others keep it.
 */
export function ClientRoad({ caseId, caseData }: { caseId: Id<"cases">; caseData: Record<string, unknown> }): ReactNode {
  const [open, setOpen] = useState<string | null>(null);
  const { on: estimates, ask } = useSavedFactUse("clientEstimates");
  const today = readerToday();
  const road = myCaseRoad(caseData);
  const lines = new Map(plainLegs(myTimeline(caseData, today), today).map((l) => [l.step.key, l]));
  // Asked once, under the first step it would say something about.
  const askAt = ask ? road.steps.find((s) => estimatedStep(s) ?? (s.state === "now" && INQUIRY_STEPS.has(s.key)))?.key : undefined;
  const inquiries = useCaseInquiries(estimates ? caseData : null);
  // One link to a form's page, at the first of its steps still to come: a second would say the same time again.
  const posted = new Map<string, { words: string; href: string; at: MyRoadStep["key"] }>();
  for (const s of road.steps) {
    const p = postedFormOf(s, caseData);
    if (p && !posted.has(p.href)) posted.set(p.href, { ...p, at: s.key });
  }
  const about = road.about.filter((f) => f.field !== "caseBasis" && f.kind !== "path");
  return (
    <section aria-labelledby="client-road" className="space-y-6">
      <h2 id="client-road" className={CARD_TITLE}>
        The case, step by step
      </h2>{" "}
      {about.length > 0 ? (
        <div className="object p-4 sm:p-5">
          <h3 className="font-heading text-lg font-bold">About the client</h3>{" "}
          <Facts caseId={caseId} of="the client" fields={about} open={open} onOpen={setOpen} onClose={() => setOpen(null)} className="mt-3" />
        </div>
      ) : null}{" "}
      <ol>
        {road.steps.map((s, i) => {
          const form = [...posted.values()].find((p) => p.at === s.key);
          const estimated = estimates ? estimatedStep(s) : null;
          return (
            <CaseStep key={s.key} id={myStepAnchor(s.key, caseRoadOf(caseData) === "family")} caseId={caseId} line={lines.get(s.key)!} mine={false} fields={[...s.numbers, ...s.dates]} today={today} last={i === road.steps.length - 1}>
              {s.key === "i751Filed" && s.state === "now" ? <I751WindowNote caseData={caseData} client className="mt-3" /> : null}{" "}
              {s.key === "o1Period" ? <O1PeriodNote caseData={caseData} client className="mt-3" /> : null}{" "}
              {s.key === "asylum" ? <AsylumStepWaits caseData={caseData} className="mt-4" /> : null}{" "}
              {s.state !== "ahead" ? <WorkPermitCounts caseData={caseData} step={s.key === "asylum" && caseData.eadFilingDate ? "ead" : s.key} className="mt-3" /> : null}{" "}
              {estimated ? <RoadStepEstimate caseData={caseData} step={estimated} client className="mt-3" /> : null}{" "}
              {askAt === s.key ? <SavedFactAsk uses={["clientEstimates"]} className="mt-3" /> : null}{" "}
              <StepInquiryLines inquiries={inquiries.filter((q) => MY_ROAD_STEP[q.step] === s.key)} whose="this" markPrivate className="mt-3" />{" "}
              {form ? (
                <Link href={form.href} className="link mt-2 inline-flex min-h-11 items-center gap-1 text-base font-semibold">
                  <KeepWhole>{form.words}</KeepWhole> <ArrowRightIcon className="size-4 shrink-0" weight="bold" aria-hidden="true" />
                </Link>
              ) : null}
            </CaseStep>
          );
        })}
      </ol>{" "}
      <CourtHearingsCard caseData={caseData as unknown as CaseDetailData} />
    </section>
  );
}
