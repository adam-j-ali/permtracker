"use client";

import type { ReactNode } from "react";

import { DeadlinesCollage, GreenCardCollage } from "@/components/greenCard/GreenCardCollage";
import { useSignupSide } from "@/lib/onboarding/signupSide";

/** What an account does for each side, in a sentence, under the sign-up form's heading. */
export const SIGNUP_LINES = {
  waiting: "We watch your case and email you the day it moves. It's free.",
  managing: "Put in a case's dates once and every deadline is worked out. It's free.",
} as const;

/** The line under "Make a free account": what the person who's signing up gets, by the side they picked. */
export function SignupLine(): ReactNode {
  const side = useSignupSide();
  return <p className="text-base leading-relaxed text-muted-foreground">{SIGNUP_LINES[side === "managing" ? "managing" : "waiting"]}</p>;
}

/**
 * The sign-up page's picture follows the answer to "Which one are you?": the green card home for someone waiting on
 * theirs (the larger group, so it's also what shows before an answer), the deadlines for someone managing cases. Each
 * is drawn from the app's own sample data (GreenCardCollage).
 */
export function SignupPicture(): ReactNode {
  const side = useSignupSide();
  const managing = side === "managing";
  return (
    <div>
      <h2 className="font-heading text-3xl font-bold leading-tight sm:text-4xl">
        {managing ? "Every client's deadlines, worked out" : "Know where your case stands"}
      </h2>{" "}
      <p className="mt-3 max-w-md text-lg leading-relaxed text-muted-foreground">
        {managing
          ? "Enter the dates, and see what's due next on every case, with a reminder before each deadline."
          : "Add your case number once. See how many cases are ahead of yours, when you'll likely hear, and what comes after that."}
      </p>{" "}
      {managing ? <DeadlinesCollage className="mt-8" /> : <GreenCardCollage className="mt-8" />}
    </div>
  );
}
