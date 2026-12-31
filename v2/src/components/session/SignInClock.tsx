"use client";

import { useAuthToken } from "@convex-dev/auth/react";
import { useEffect } from "react";

import { onActivity, startIdleClock } from "@/lib/auth/idleClock";

/**
 * On the sign-in pages, with nobody signed in: the idle clock starts over, so the app's first page after signing in reads
 * a new half hour and never the last person's (timeUpBoot.ts). With a session still open here the clock is left alone:
 * opening the password reset page can't bring back an account whose time ran out.
 */
export function SignInClock() {
  const nobody = useAuthToken() === null;
  useEffect(() => {
    if (!nobody) return;
    const start = () => startIdleClock(Date.now());
    start();
    return onActivity(start);
  }, [nobody]);
  return null;
}
