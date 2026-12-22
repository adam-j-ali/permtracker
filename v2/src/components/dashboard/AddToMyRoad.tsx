"use client";

import type { ReactNode } from "react";
import { PathIcon } from "@phosphor-icons/react";

import { AccountPasteButton } from "@/components/cases/AccountPasteButton";
import { cn } from "@/lib/utils";
import { RoadNumberForm } from "./RoadNumberForm";
import { WIDGET_CONTAINER_CLASSES } from "./widget-primitives";

/**
 * The green card home's box for any number from a person's own case (RoadNumberForm, convex/myRoad.ts): a PERM case,
 * a wage request or a USCIS receipt lands on its step of their road, its dates fill from DOL, our checks and their USCIS
 * account, and its alert starts. Setup's "Add your case" step uses the same form.
 */
export function AddToMyRoad({ className, initialNumber, quiet = false }: { className?: string; initialNumber?: string; quiet?: boolean }): ReactNode {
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
            Add a case number to your road
          </h2>
        </div>
      </div>{" "}
      <RoadNumberForm className="mt-4 px-5" initialNumber={initialNumber} quiet={quiet} />{" "}
      <div className="px-5 pb-4 pt-1">
        <AccountPasteButton from="home" className="text-base">
          Or add everything from your USCIS account
        </AccountPasteButton>
      </div>
    </section>
  );
}
