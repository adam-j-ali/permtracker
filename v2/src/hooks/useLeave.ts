"use client";

import { useAuthActions, useAuthToken } from "@convex-dev/auth/react";
import { useCallback, useEffect, useRef } from "react";

import { currentPage, loginHrefFor } from "@/lib/auth/returnTo";
import { stopKeeping } from "@/lib/auth/keepSignedIn";
import { leaveSignOutNote, OUT_PARAM, sessionOf, signOutNote, type SignOutWhy } from "@/lib/auth/signedOut";
import { useAuthContext } from "@/lib/contexts/AuthContext";

/** The server's answer is waited for this long, then the page leaves anyway. */
const WAIT_MS = 8_000;

/** Whoever ran out of time comes back to their page. Whoever chose to leave gets a plain sign-in page. */
const COMES_BACK: readonly SignOutWhy[] = ["idle"];

const go = (address: string) => window.location.assign(address);

/**
 * The one way out of the app: the account menu, the idle sign-out, "Sign out" on its warning and both account deletions.
 *
 * It always ends on the sign-in page, by a full load, so nothing of the account stays in memory. The library clears the
 * session's cookies through our server and never says when that failed, so the note left first names the session: with no
 * connection the cookies are still there on the next load, and SessionKeeper finishes the job then.
 */
export function useLeave(to: (address: string) => void = go): (why: SignOutWhy) => Promise<void> {
  const { signOut } = useAuthActions();
  const { beginSignOut } = useAuthContext();
  const token = useAuthToken();
  const held = useRef(token);
  useEffect(() => {
    held.current = token;
  }, [token]);
  const leaving = useRef(false);

  return useCallback(
    async (why) => {
      if (leaving.current) return;
      leaving.current = true;
      const session = sessionOf(held.current);
      const before = signOutNote();
      const tries = before && before.session === session ? before.tries + 1 : 1;
      leaveSignOutNote({ why, at: Date.now(), session, tries });
      stopKeeping();
      beginSignOut(why);
      // A rejection here comes after the cookies are gone (the page cache's server action, from an older release).
      await Promise.race([signOut().catch(() => {}), new Promise((done) => setTimeout(done, WAIT_MS))]);
      to(loginHrefFor(COMES_BACK.includes(why) ? currentPage() : "", { [OUT_PARAM]: why }));
    },
    [beginSignOut, signOut, to],
  );
}
