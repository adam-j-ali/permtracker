import { roadStepLook } from "@/components/status/stage-visuals";
import { cn } from "@/lib/utils";

/** A road step's mark: its icon on its own colour, the same on every page that names the step. Its name stands beside it. */
export function StepMark({ step, className, iconClassName = "size-5" }: { step: string; className?: string; iconClassName?: string }) {
  const { fill, onFill, icon: Mark } = roadStepLook(step);
  return (
    <span aria-hidden="true" className={cn("grid size-10 shrink-0 place-items-center border-2 border-foreground", fill, onFill, className)}>
      <Mark weight="bold" className={iconClassName} />
    </span>
  );
}
