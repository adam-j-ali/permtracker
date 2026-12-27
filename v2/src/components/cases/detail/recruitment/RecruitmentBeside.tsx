"use client";

import { recruitmentBegan } from "@convex/lib/road/recruitmentDays";

import { StepBeside } from "@/components/timeline/StepBeside";
import { useStepPeers } from "@/hooks/useStepPeers";
import { compareStep, type PeerCase } from "@/lib/stepPeers";

import { SameMonthLine } from "./SameMonthLine";

/** How long other cases took from their first recruitment step to filing, with this case's own day among them. Both sides' pages draw it. */
export function RecruitmentBeside({ values, side, today }: { values: Readonly<Record<string, unknown>>; side: "own" | "firm"; today: string }) {
  const began = recruitmentBegan(values);
  const peers = useStepPeers(Boolean(began), values.caseBasis);
  const c = compareStep("recruitment", values.eta9089FilingDate ? "done" : "now", values as PeerCase, peers, null, today);
  return (
    <div className="space-y-3">
      {c ? (
        <>
          <h3 className="font-heading text-lg font-bold">Beside other cases&apos; recruitment</h3> <StepBeside c={c} side={side} />
        </>
      ) : null}
      {/* Until the state groups have been built once, the case's month says how others went. */}
      {peers && !peers.recruitment ? <SameMonthLine began={began} /> : null}
    </div>
  );
}
