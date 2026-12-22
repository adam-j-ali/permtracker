"use client";

import type { ReactNode } from "react";
import { InfoIcon } from "@phosphor-icons/react/ssr";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

/**
 * The (i) beside a date the app works out: a tap, a click or Enter opens the rule that set it. A button and a
 * popover, never a hover tooltip, so a phone and a keyboard reach it. The 44px target takes no room in the line.
 */
export function RuleHint({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <Popover>
      <PopoverTrigger
        type="button"
        aria-label={label}
        className={cn(
          "-my-3 -mx-2 inline-flex size-11 shrink-0 cursor-pointer items-center justify-center align-middle text-muted-foreground focus-visible:outline-2 focus-visible:-outline-offset-8 focus-visible:outline-primary",
          className,
        )}
      >
        <InfoIcon className="size-4" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent side="top" collisionPadding={12} className="w-72 space-y-2 text-sm font-normal leading-relaxed">
        {children}
      </PopoverContent>
    </Popover>
  );
}
