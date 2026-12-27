"use client";

import { useEffect, useLayoutEffect } from "react";
import { usePathname } from "next/navigation";

import { googleDidNotFinish } from "@/lib/auth/googleAttempt";
import { startIdleClock } from "@/lib/auth/idleClock";
import { noteSignInPress } from "@/lib/auth/signInFrom";
import { loadOwnNumbers, markSignedIn } from "@/lib/search/ownNumbers";

const AUTH_PAGES = new Set(["/login", "/signup", "/reset-password"]);

/**
 * Two small jobs on every logged-out page, for a sign-in that ends back on one. It draws nothing.
 *
 * It notes the page a plain "Sign in" link was pressed on (src/lib/auth/signInFrom.ts). And it finishes a Google
 * sign-in that came back here: the public pages hold no session, so the mark that this browser is signed in is set
 * from the attempt this tab made and then checked against the account, which takes it away again if nobody signed in.
 */
export function PublicSignIn() {
  const pathname = usePathname();

  useEffect(() => {
    // The capture phase, so the page is noted before the link's own handler starts the move.
    document.addEventListener("click", noteSignInPress, true);
    return () => document.removeEventListener("click", noteSignInPress, true);
  }, []);

  useLayoutEffect(() => {
    // The sign-in pages read the attempt themselves, to say it didn't finish.
    if (AUTH_PAGES.has(pathname) || !googleDidNotFinish()) return;
    startIdleClock(Date.now());
    markSignedIn();
    void loadOwnNumbers();
  }, [pathname]);

  return null;
}
