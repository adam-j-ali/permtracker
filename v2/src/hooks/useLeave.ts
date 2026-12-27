"use client";

import { useAuthActions, useAuthToken } from "@convex-dev/auth/react";
import { useMutation } from "convex/react";
import { useCallback, useEffect, useRef } from "react";

import { currentPage, loginHrefFor } from "@/lib/auth/returnTo";
import { stopKeeping } from "@/lib/auth/keepSignedIn";
import { leaveSignOutNote, OUT_PARAM, sessionOf, signOutNote, type SignOutWhy } from "@/lib/auth/signedOut";
import { useAuthContext } from "@/lib/contexts/AuthContext";
import { pushAddressHere } from "@/lib/pushSubscription";
import { captureError } from "@/lib/sentry";
import { api } from "@convex/_generated/api";

/** The server's answer is waited for this long, then the page leaves anyway. */
const WAIT_MS = 8_000;
/** And this long for the account's notifications to stop: signing out matters more. */
const PUSH_WAIT_MS = 3_000;

const atMost = <T,>(ms: number, work: Promise<T>, otherwise: T): Promise<T> =>
  Promise.race([work, new Promise<T>((done) => setTimeout(() => done(otherwise), ms))]);

/** Whoever ran out of time comes back to their page. Whoever chose to leave gets a plain sign-in page. */
const COMES_BACK: readonly SignOutWhy[] = ["idle"];

const go = (address: string) => window.location.assign(address);

/**
 * The one way out of the app: the account menu, the idle sign-out, "Sign out" on its warning and both account deletions.
 *
 * It always ends on the sign-in page, by a full load, so nothing of the account stays in memory. The library clears the
 * session's cookies through our server and never says when that failed, so the note left first names the session: with no
 * connection the cookies are still there on the next load, and SessionKeeper finishes the job then.
 *
 * Someone who pressed "Sign out" also stops getting the account's notifications in this browser. Whoever ran out of time
 * goes on getting them: people count on case news arriving while they're signed out.
 */
export function useLeave(to: (address: string) => void = go): (why: SignOutWhy) => Promise<void> {
  const { signOut } = useAuthActions();
  const { beginSignOut } = useAuthContext();
  const leaveBrowser = useMutation(api.pushSubscriptions.leaveBrowser);
  const token = useAuthToken();
  const held = useRef(token);
  useEffect(() => {
    held.current = token;
  }, [token]);
  const leaving = useRef(false);
  /** Whether the account's notifications came to this browser, and have stopped. */
  const stopHere = useCallback(async () => {
    try {
      const endpoint = await pushAddressHere();
      return endpoint !== null && (await leaveBrowser({ endpoint }));
    } catch (error) {
      captureError(error, { operation: "leaveBrowser" });
      return false;
    }
  }, [leaveBrowser]);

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
      // While the session is still open to ask with.
      const stopped = why === "chosen" && (await atMost(PUSH_WAIT_MS, stopHere(), false));
      // A rejection here comes after the cookies are gone (the page cache's server action, from an older release).
      await atMost(WAIT_MS, signOut().catch(() => {}), undefined);
      to(loginHrefFor(COMES_BACK.includes(why) ? currentPage() : "", { [OUT_PARAM]: stopped ? "quiet" : why }));
    },
    [beginSignOut, signOut, stopHere, to],
  );
}
