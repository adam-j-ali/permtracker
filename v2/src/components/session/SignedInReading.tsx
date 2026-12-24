"use client";

import { useEffect } from "react";

import { noteActivity, onActivity } from "@/lib/auth/idleClock";
import { hasSignedInMark } from "@/lib/search/ownNumbers";

/** Reading the public pages counts as using the site, so the app's open tabs don't sign a reader out meanwhile. */
export function SignedInReading() {
  useEffect(() => {
    if (!hasSignedInMark()) return;
    const did = () => noteActivity(Date.now());
    did();
    return onActivity(did);
  }, []);
  return null;
}
