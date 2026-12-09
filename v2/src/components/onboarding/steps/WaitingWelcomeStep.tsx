"use client";

import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { GreenCardRoadList } from "../GreenCardRoadList";

/**
 * Setup's first screen for someone waiting on their own green card: the road they're on, and what the account does
 * with the numbers they add. The case manager's first screen (WelcomeStep) shows the PERM deadlines instead.
 */
export function WaitingWelcomeStep({ onNext }: { onNext: () => void }): ReactNode {
  return (
    <div className="flex flex-col items-center px-2">
      <h2 className="mb-2 text-center font-heading text-2xl font-bold sm:text-3xl">Welcome to PERM Tracker</h2>{" "}
      <p className="mb-6 max-w-md text-center text-base text-muted-foreground">
        Add any number from your case. We fill in its dates, show where you are on the road to your green card, and
        email you when it moves.
      </p>{" "}
      <GreenCardRoadList className="mb-8 max-w-md" />{" "}
      <Button onClick={onNext} size="lg" className="w-full max-w-sm">
        Add your case
      </Button>
    </div>
  );
}
