"use client";

import type { ReactNode } from "react";

import { GreenCardRoadList } from "@/components/onboarding/GreenCardRoadList";
import { useSignupSide } from "@/lib/onboarding/signupSide";

/**
 * The sign-up page's picture follows the answer to "Which one are you?": the case manager's dashboard by default, the
 * road to a green card for someone waiting on theirs, so the page beside the question shows what they'll get.
 */
export function SignupPicture({ children }: { children: ReactNode }): ReactNode {
  const side = useSignupSide();
  if (side !== "waiting") return children;
  return (
    <figure>
      <GreenCardRoadList />{" "}
      <figcaption className="mt-4 text-base font-semibold text-muted-foreground">
        Every step to your green card, with where you are and when the next one is likely.
      </figcaption>
    </figure>
  );
}
