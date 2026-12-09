"use client";

import type { ReactNode } from "react";
import { SiteImage } from "@/components/ui/site-image";
import { useSignupSide } from "@/lib/onboarding/signupSide";

/**
 * The green card home, as the app draws it for a sample case: its answer card (the step, when it's likely decided,
 * what comes next and the figures that place the person), with the road it sits above laid under it.
 */
function GreenCardPreview(): ReactNode {
  return (
    <figure>
      <div className="relative pb-3 pr-3">
        <SiteImage
          src="/images/signup/green-card-answer.webp"
          width={1372}
          height={790}
          sizes="(min-width: 1024px) 32rem, 100vw"
          className="h-auto w-full"
          alt="The green card home for a sample case. Step 3 of 7: at DOL's PERM review, 238 days in, likely decided around Jan 12, 2027, with the I-140 next. Beside it: 21,380 cases ahead and 61% of its filing month decided."
        />{" "}
        <div className="relative -mt-4 ml-6 border-2 border-foreground bg-[#fafafa] p-2 shadow-hard sm:ml-10">
          <SiteImage
            src="/images/signup/green-card-road.webp"
            width={2208}
            height={202}
            sizes="(min-width: 1024px) 30rem, 90vw"
            className="h-auto w-full"
            alt="Its road: the wage request and recruitment done, PERM where the case is, then the I-140, the green card line, the I-485 or consulate, and the green card."
          />
        </div>
      </div>{" "}
      <figcaption className="mt-5 text-base font-semibold text-muted-foreground">
        Your green card home: where you are, when the next step is likely, and an email when anything moves. Sample case
      </figcaption>
    </figure>
  );
}

/**
 * The sign-up page's picture follows the answer to "Which one are you?": the green card home for someone waiting on
 * theirs (the larger group, so it's also what shows before an answer), the case manager's dashboard for someone
 * managing cases.
 */
export function SignupPicture({ children }: { children: ReactNode }): ReactNode {
  const side = useSignupSide();
  return side === "managing" ? children : <GreenCardPreview />;
}
