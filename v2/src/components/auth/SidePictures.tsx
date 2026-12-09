"use client";

import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Real pictures of what each side of the app holds, for the sign-up question's two choices: the green card home's
 * road with the person's step lit, and the case manager's deadline board. Each is a crop of the app's own screenshot,
 * framed like a window into it. Decorative: the choice's own words say it.
 */

function Shot({ src, size, position, className }: { src: string; size: string; position: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn("block h-full w-full border-2 border-foreground bg-[#fafafa] bg-no-repeat", className)}
      style={{ backgroundImage: `url(${src})`, backgroundSize: size, backgroundPosition: position }}
    />
  );
}

/** The road's first steps: two done in ink, the person's own in lime. */
export function MiniRoad({ className }: { className?: string }): ReactNode {
  return <Shot src="/images/signup/green-card-road.webp" size="235% auto" position="0% 38%" className={className} />;
}

/** The deadline board's first groups: overdue in red, this week in yellow. */
export function MiniBoard({ className }: { className?: string }): ReactNode {
  return <Shot src="/images/for-attorneys/dashboard-light.webp" size="190% auto" position="6% 17%" className={className} />;
}
