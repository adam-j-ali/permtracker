import { StepPlacesTable } from "@/components/community/StepPlacesTable";
import { PageSection } from "@/components/data/PageSection";
import { formatDays, formatInt } from "@/lib/format";
import type { PackedStepPlaces } from "@/lib/stepPlaces";

export const STEP_PLACES_ID = "step-places";

/** The closed section's line: the step it opens on, from its quickest place's median to its slowest's. */
function spanLine(data: PackedStepPlaces, start?: string): string | undefined {
  const step = data.steps.find((s) => s.key === start) ?? data.steps[0];
  const medians = step?.rows.flatMap(([, , median]) => (median === null ? [] : [median])) ?? [];
  if (!step || medians.length === 0) return undefined;
  const [low, high] = [Math.min(...medians), Math.max(...medians)];
  return low === high ? `${step.label}: a median of ${formatDays(low)}.` : `${step.label}: medians from ${formatInt(low)} to ${formatDays(high)}, by place.`;
}

/** "Pick a step, see every place": drawn only where one of the page's steps has a place with a figure. `foldOnWide` shuts it on a computer too. */
export function StepPlacesSection({ data, start, foldOnPhone = false, foldOnWide = false }: { data: PackedStepPlaces | null; start?: string; foldOnPhone?: boolean; foldOnWide?: boolean }) {
  if (!data) return null;
  return (
    <PageSection id={STEP_PLACES_ID} title="Pick a step, see every place" foldOnPhone={foldOnPhone} foldOnWide={foldOnWide} foldLine={spanLine(data, start)}>
      <StepPlacesTable data={data} start={start} />
    </PageSection>
  );
}
