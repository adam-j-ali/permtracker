import type { ReactNode } from "react";

import { KeepWhole } from "@/components/ui/keep-whole";
import { lcaClosed } from "@/lib/lcaClosed";
import { cn } from "@/lib/utils";

/** On an H-1B whose LCA DOL denied or the employer withdrew: what that means and what can come next. */
export function LcaClosedNote({ status, className }: { status: string | null | undefined; className?: string }): ReactNode {
  const closed = lcaClosed(status);
  if (!closed) return null;
  return (
    <section aria-label="What this LCA means now" className={cn("border-2 border-border bg-tint p-4 text-base leading-relaxed", className)}>
      <p className="font-semibold">
        <KeepWhole>{closed.title}</KeepWhole>
      </p>{" "}
      <p className="mt-1">
        <KeepWhole>{closed.meaning}</KeepWhole>
      </p>{" "}
      <p className="mt-2">
        <KeepWhole>{closed.next}</KeepWhole>
      </p>
    </section>
  );
}
