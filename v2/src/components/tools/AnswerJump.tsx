import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * The line under a long form that carries the answer's verdict and links up to the answer above it. Not a second live
 * region: the answer itself is the one that's announced. Its target takes focus (tabIndex -1).
 */
export function AnswerJump({ to, className, icon, children }: { to: string; className?: string; icon?: ReactNode; children: ReactNode }) {
  return (
    <a href={`#${to}`} className={cn("flex min-h-11 items-center gap-3 border-2 border-border p-3 text-base font-bold text-foreground underline", className)}>
      {icon}{" "}
      <span>{children}</span>
    </a>
  );
}
