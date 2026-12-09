"use client";

import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { SiteImage } from "@/components/ui/site-image";

/**
 * Setup's first screen for someone waiting on their own green card: the home they're about to get, as the app draws it
 * for a sample case (the answer card, and the road under it), and what the account does with the numbers they add.
 * The case manager's first screen (WelcomeStep) shows the PERM deadlines instead.
 */
export function WaitingWelcomeStep({ onNext }: { onNext: () => void }): ReactNode {
  return (
    <div className="flex flex-col items-center px-2">
      <h2 className="mb-2 text-center font-heading text-2xl font-bold sm:text-3xl">Welcome to PERM Tracker</h2>{" "}
      <p className="mb-6 max-w-md text-center text-base text-muted-foreground">
        Add any number from your case. We fill in its dates, show where you are on the road to your green card, and
        email you when it moves.
      </p>{" "}
      <figure className="mb-8 w-full max-w-lg">
        <div className="relative pb-3 pr-3">
          <SiteImage
            src="/images/signup/green-card-answer.webp"
            width={1372}
            height={790}
            sizes="(min-width: 640px) 32rem, 92vw"
            className="h-auto w-full"
            alt="Your green card home for a sample case: the step it's at, when it's likely decided, what comes next, and the figures that place it in line."
          />{" "}
          <div className="relative -mt-4 ml-6 border-2 border-foreground bg-[#fafafa] p-2 shadow-hard">
            <SiteImage
              src="/images/signup/green-card-road.webp"
              width={2208}
              height={202}
              sizes="(min-width: 640px) 30rem, 85vw"
              className="h-auto w-full"
              alt="Its road: the wage request and recruitment done, PERM where the case is, then the I-140, the green card line, the I-485 or consulate, and the green card."
            />
          </div>
        </div>{" "}
        <figcaption className="mt-3 text-center text-sm text-muted-foreground">Your green card home, drawn for a sample case</figcaption>
      </figure>{" "}
      <Button onClick={onNext} size="lg" className="w-full max-w-sm">
        Add your case
      </Button>
    </div>
  );
}
