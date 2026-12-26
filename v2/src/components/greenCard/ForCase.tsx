import { KeepWhole } from "@/components/ui/keep-whole";
import { forCase, type CaseName } from "@/lib/myCase/whose";
import { cn } from "@/lib/utils";

/** Which case a section's lines are for, under its heading, when the account holds more than one. */
export function ForCase({ whose, className }: { whose: CaseName | null | undefined; className?: string }) {
  if (!whose) return null;
  return (
    <p className={cn("mt-1 text-base text-muted-foreground", className)} data-private={whose.named ? true : undefined} data-for-case="">
      <KeepWhole>{forCase(whose)}</KeepWhole>
    </p>
  );
}
