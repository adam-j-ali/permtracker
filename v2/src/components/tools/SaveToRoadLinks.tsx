"use client";

import { ArrowRightIcon } from "@phosphor-icons/react";

import { buttonVariants } from "@/components/ui/button";
import { IntentLink } from "@/components/ui/intent-link";
import { analytics } from "@/lib/analytics";
import { rememberCarriedNumber, roadAuthHref, type CarriedNumber } from "@/lib/carriedCase";

/**
 * The road half of the box a lookup ends with (LookupFollowBox): sign-up on the waiting side, or sign-in, each with
 * the number on the address and kept in this browser too, so it survives the emailed code and a Google sign-in
 * (src/lib/carriedCase.ts). Lime only when the road is the box's one choice; beside an email form, the form's button
 * is the lime one.
 */
export function SaveToRoadLinks({
  carried,
  kind,
  primary = false,
}: {
  /** The number to carry; none for a block page, where the person adds their own receipt. */
  carried: CarriedNumber | null;
  /** The kind of lookup, for the count of which results lead to sign-ups. */
  kind: string;
  primary?: boolean;
}) {
  const go = (door: "signup" | "login") => {
    if (carried) rememberCarriedNumber(carried);
    analytics.capture("lookup_box_road", { door, kind, carried: carried !== null });
  };
  return (
    <div data-next-step className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
      <IntentLink
        href={roadAuthHref("/signup", carried)}
        onClick={() => go("signup")}
        className={buttonVariants({ variant: primary ? "default" : "outline", size: "lg" })}
      >
        Save it to my road
        <ArrowRightIcon weight="bold" aria-hidden="true" />
      </IntentLink>{" "}
      <IntentLink
        href={roadAuthHref("/login", carried)}
        onClick={() => go("login")}
        className="link inline-flex min-h-11 items-center text-base"
      >
        Have an account? Sign in
      </IntentLink>
    </div>
  );
}
