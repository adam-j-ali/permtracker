"use client";

import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Where the sign-up page finds the address an alert form just used: this tab's session storage, never the link. */
export const SIGNUP_EMAIL_KEY = "pt:signup-email";

/**
 * Under every alert form's "check your email" line: a free account for the address just typed, or sign in. People
 * who follow a receipt or a case asked for accounts, and none of the 125 receipts followed on Dec 8 2026 sat on one.
 * Public pages can't tell who's signed in (no auth provider on them, so they stay static), hence both choices.
 */
export function AccountOffer({ email, className }: { email: string; className?: string }) {
  const handOver = () => {
    try {
      window.sessionStorage.setItem(SIGNUP_EMAIL_KEY, email);
    } catch {
      // Storage refused (a private window): sign-up simply starts with an empty box.
    }
  };
  return (
    <div className={cn("mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-base", className)}>
      <span className="text-soft">
        Keep every receipt, case and step in one place, with this email.{" "}
      </span>{" "}
      <Link href="/signup" onClick={handOver} className={cn(buttonVariants(), "min-h-11")}>
        Make a free account
      </Link>{" "}
      <span className="text-soft">
        Or{" "}
        <Link href="/login" className="underline underline-offset-4">
          sign in
        </Link>{" "}
        if you have one.
      </span>
    </div>
  );
}
