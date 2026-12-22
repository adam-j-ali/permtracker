import { RoadStations } from "@/components/greenCard/JourneyMap";
import { caseRoadView, type RoadCase } from "@/lib/caseRoadView";

/**
 * The case form's header picture: the case's own road (src/lib/caseRoadView.ts, the case page's), each stop filled as
 * the form is, redrawn as a date is typed. How many of the form's sections are complete sits under it.
 */
export function FormRoad({ values, complete, total }: { values: object; complete: number; total: number }) {
  const steps = caseRoadView(values as RoadCase).map((s) => ({ key: s.id, name: s.name, state: s.state }));
  return (
    <div className="object bg-card p-4 sm:p-6">
      <RoadStations steps={steps} label="The case, step by step" mine={false} />{" "}
      <p className="mt-4 text-sm text-muted-foreground">
        <span className="font-semibold text-foreground">{`${complete} of ${total} sections complete.`}</span>{" "}
        Fill in what you have. Save any time and come back later.
      </p>
    </div>
  );
}
