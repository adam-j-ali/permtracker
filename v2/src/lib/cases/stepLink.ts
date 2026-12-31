/**
 * Where a step of a road is on its case's page: the anchor its panel carries (StepFrame) and the links to it from every
 * road that draws the step (RoadStations). One name a step: the one road's id (caseRoadView).
 */

import { roadStepId, type MyRoadStep } from "@/lib/myCase/road";
import { caseTypeOf } from "@/lib/perm";

export const stepAnchor = (id: string): string => `step-${id}`;

/** A step of the case's page (myCaseRoad's key) by the same anchor: a family's petition is its I-130. */
export const myStepAnchor = (key: MyRoadStep["key"], family: boolean): string => stepAnchor(roadStepId(key, family) ?? key);

export const caseStepHref = (caseId: string, id: string): string => `/cases/${caseId}#${stepAnchor(id)}`;

/**
 * Whether the case's page draws the H-1B's steps (h1bSteps): only an H-1B case's does. A case marked as the person's
 * visa and since made another kind has a page with other steps, so its H-1B stations aren't links.
 */
export const drawsH1bSteps = (c: object): boolean => caseTypeOf(c as Parameters<typeof caseTypeOf>[0]) === "h1b";
