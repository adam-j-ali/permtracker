"use client";

import type { ReactNode } from "react";

import { DeadlinesCollage, GreenCardCollage } from "@/components/greenCard/GreenCardCollage";
import { useSignupSide } from "@/lib/onboarding/signupSide";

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
        {managing ? "Every client's deadlines, worked out" : "Your green card, worked out"}
      </h2>{" "}
      <p className="mt-3 max-w-md text-lg leading-relaxed text-muted-foreground">
        {managing
          ? "Enter a case's dates and every deadline is worked out and sorted, with a reminder before each one."
          : "Add your case number and see where you are, when your step is likely done, and how people who filed when you did are getting on."}
      </p>{" "}
      {managing ? <DeadlinesCollage className="mt-8" /> : <GreenCardCollage className="mt-8" />}
    </div>
  );
}
