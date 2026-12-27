"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";

import { FoldCaret } from "@/components/data/Fold";

import { JobStateWages } from "./JobStateWages";
import { RequirementsCheckBox } from "./RequirementsCheckBox";

// Asked for by few, so its questions load only when opened.
const LevelEstimator = dynamic(() => import("@/components/tools/LevelEstimator").then((m) => m.LevelEstimator));

/**
 * What a job's code says about its wage, the same on a firm's case and a person's own: DOL's four levels in the job's
 * state, the level it will likely get while none is saved, the public tool with both filled in, and whether the degree
 * and experience it asks for are more than usual.
 */
export function JobWages({ soc, state, level }: { soc: string; state?: string; level?: string }) {
  const [estimating, setEstimating] = useState(false);
  return (
    <>
      {state ? <JobStateWages soc={soc} state={state} /> : null}{" "}
      {level ? null : (
        <details className="group/fold mt-3" onToggle={(e) => e.currentTarget.open && setEstimating(true)}>
          <summary className="link inline-flex min-h-11 cursor-pointer items-center text-base font-bold gap-1.5">
            Which wage level will DOL likely give this job? <FoldCaret />
          </summary>{" "}
          {estimating ? <LevelEstimator soc={soc} /> : null}
        </details>
      )}{" "}
      <p className="mt-3 text-sm">
        <Link href={`/tools/wage-levels?soc=${encodeURIComponent(soc)}${state ? `&state=${encodeURIComponent(state)}` : ""}`} className="link font-bold">
          {level ? "Compare this wage with DOL's four levels" : "Estimate the wage level and see DOL's four wages"}
        </Link>
      </p>{" "}
      <RequirementsCheckBox soc={soc} />
    </>
  );
}
