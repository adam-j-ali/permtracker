"use client";

import { handEmailOver } from "@/lib/auth/handedEmail";
import { rememberCarriedNumber, roadAuthHref, type CarriedNumber } from "@/lib/carriedCase";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Under every alert form's "check your email" line: a free account for the address just typed, or sign in. People
 * who follow a receipt or a case asked for accounts, and none of the 125 receipts followed on Dec 8 2026 sat on one.
 * Public pages can't tell who's signed in (no auth provider on them, so they stay static), hence both choices.
 */
export function AccountOffer({ email, carry = null, quiet = false, className }: {
  email: string;
  carry?: CarriedNumber | null;
  /** Another button on the card is the next step (opening the mailbox), so this one steps back. */
  quiet?: boolean;
  className?: string;
}) {
  const handOver = () => handEmailOver(email);
  // The number just followed, carried through sign-up onto the person's road (src/lib/carriedCase.ts), with what the
  // road adds for it. Of 1,133 people who asked for an alert in the 30 days to Dec 13 2026, 24 made an account.
  if (carry) {
    return (
      <div className={cn("mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-base", className)}>
        <span className="text-soft">See it on your own road: when it&apos;s likely decided, how people like you are doing, and what to do next.</span>{" "}
        <Link
          href={roadAuthHref("/signup", carry)}
          onClick={() => {
            handOver();
            rememberCarriedNumber(carry);
          }}
          className={cn(buttonVariants({ variant: quiet ? "outline" : "default" }), "min-h-11")}
        >
          Save it to my road
        </Link>{" "}
        <span className="text-soft">
          Or{" "}
          <IntentLink
            href={roadAuthHref("/login", carry)}
            onClick={() => {
              handOver();
              rememberCarriedNumber(carry);
            }}
            className="underline underline-offset-4"
          >
            sign in
          </IntentLink>{" "}
          if you have an account.
        </span>
      </div>
    );
  }
  return (
    <div className={cn("mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-base", className)}>
      <span className="text-soft">
        Keep every receipt, case and step in one place, with this email.{" "}
      </span>{" "}
      <IntentLink href="/signup" onClick={handOver} className={cn(buttonVariants({ variant: quiet ? "outline" : "default" }), "min-h-11")}>
        Make a free account
      </IntentLink>{" "}
      <span className="text-soft">
        Or{" "}
        <IntentLink href="/login" onClick={handOver} className="underline underline-offset-4">
          sign in
        </IntentLink>{" "}
        if you have one.
      </span>
    </div>
  );
}
