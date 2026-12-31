import { cn } from "@/lib/utils";

/** The stage's colour down a case row's edge, as on the folder tabs; `fill` is caseStageVisual's. The row is `relative`. */
export function StageStripe({ fill }: { fill: string | undefined }) {
  return <span aria-hidden="true" className={cn("absolute inset-y-0 left-0 w-1.5", fill ?? "bg-muted")} />;
}
