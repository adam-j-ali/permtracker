import { caseRoadView, type RoadViewStep } from "@/lib/caseRoadView";

/**
 * A shared case's road as the person it's shared with reads it: the visa step ticked only when the server says a visa
 * number is available (clientCaseLinks.sharedVisaCurrent). The step's note asking for a missing category, country or
 * date is left out: the page never holds the country of birth, so the note would ask for one the case may already
 * have, and nothing can be added here.
 */
export function sharedRoadView(c: object, visaCurrent: boolean | null): RoadViewStep[] {
  return caseRoadView({ ...c, ...(visaCurrent === null ? {} : { visaCurrent }) } as Parameters<typeof caseRoadView>[0]).map((s) =>
    s.id === "visa" ? { ...s, note: undefined } : s,
  );
}
