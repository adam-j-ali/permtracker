import { StepPlacesTable } from "@/components/community/StepPlacesTable";
import { PageSection } from "@/components/data/PageSection";
import type { PackedStepPlaces } from "@/lib/stepPlaces";

export const STEP_PLACES_ID = "step-places";

/** "Pick a step, see every place": drawn only where one of the page's steps has a place. */
export function StepPlacesSection({ data, start }: { data: PackedStepPlaces | null; start?: string }) {
  if (!data) return null;
  return (
    <PageSection id={STEP_PLACES_ID} title="Pick a step, see every place">
      <StepPlacesTable data={data} start={start} />
    </PageSection>
  );
}
