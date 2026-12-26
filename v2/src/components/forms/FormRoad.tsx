import { RoadStations } from "@/components/greenCard/JourneyMap";
import type { SectionName } from "@/hooks/useSectionState";
import { caseRoadView, type RoadCase } from "@/lib/caseRoadView";

/** The section each stop's dates are typed in; the visa number's wait, the I-485 and the consulate share one. */
const SECTION_OF: Readonly<Record<string, SectionName>> = {
  pwd: "pwd",
  recruitment: "recruitment",
  perm: "eta9089",
  i130: "i130",
  i140: "i140",
  visa: "greenCard",
  i485: "greenCard",
  consular: "greenCard",
  card: "greenCard",
};

/**
 * The case form's header picture: the case's own road (src/lib/caseRoadView.ts, the case page's), each stop filled as
 * the form is, redrawn as a date is typed. Pressing a stop opens its section. How many of the form's sections are
 * complete sits under it.
 */
export function FormRoad({ values, complete, total, onSection }: { values: object; complete: number; total: number; onSection?: (section: SectionName) => void }) {
  const steps = caseRoadView(values as RoadCase).map((s) => ({ key: s.id, name: s.name, state: s.state }));
  // A road with its own steps (asylum, TPS and the rest) fills them in on the case's page, so its stops go nowhere here.
  const pick = onSection && steps.every((s) => SECTION_OF[s.key]) ? (key: string) => onSection(SECTION_OF[key]!) : undefined;
  return (
    <div className="object bg-card px-2 py-4 sm:p-6">
      <RoadStations
        steps={steps}
        label="The case, step by step"
        mine={false}
        onPick={pick}
      />{" "}
      <p className="mt-4 max-sm:px-2 text-sm text-muted-foreground">
        <span className="font-semibold text-foreground">{`${complete} of ${total} sections complete.`}</span>{" "}
        {pick ? "Pick a step to fill in its dates, and save any time." : "Fill in what you have. Save any time and come back later."}
      </p>
    </div>
  );
}
