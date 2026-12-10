"use client";

import type { ReactNode } from "react";
import { PathIcon } from "@phosphor-icons/react";

import { KeepWhole } from "@/components/ui/keep-whole";
import { cn } from "@/lib/utils";
import { RoadNumberForm } from "./RoadNumberForm";
import { WIDGET_CONTAINER_CLASSES } from "./widget-primitives";

/**
 * The green card home's box for any number from a person's own case (RoadNumberForm, convex/myRoad.ts): a PERM case,
 * a wage request or a USCIS receipt lands on its step of their road, its dates fill from DOL, our checks and their USCIS
 * account, and its alert starts. Setup's "Add your case" step uses the same form.
 */
export function AddToMyRoad({ className, initialNumber }: { className?: string; initialNumber?: string }): ReactNode {
  return (
    <section
      id="add-receipt"
      data-tour="add-receipt"
      aria-labelledby="add-to-road-title"
      className={cn(WIDGET_CONTAINER_CLASSES, "scroll-mt-24", className)}
    >
      <div className="flex items-start gap-3 px-5 pt-5">
        <PathIcon className="mt-0.5 size-6 shrink-0 text-primary-text" weight="bold" aria-hidden="true" />{" "}
        <div>
          <h2 id="add-to-road-title" className="font-heading text-lg font-bold leading-tight">
            Add a number to your road
          </h2>{" "}
          <p className="mt-1 text-sm text-muted-foreground">
            <KeepWhole>
              {"Any number from your own case: your PERM case (G-100-…), your wage request (P-100-…) or a USCIS " +
                "receipt (three letters and ten digits, on your I-797 notice). It goes on its step, its dates fill in " +
                "on their own, and you get an email when it moves."}
            </KeepWhole>
          </p>
        </div>
      </div>{" "}
      <RoadNumberForm className="mt-4 px-5 pb-5" initialNumber={initialNumber} />
    </section>
  );
}
