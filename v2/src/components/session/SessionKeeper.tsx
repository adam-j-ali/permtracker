"use client";

import { useAuthToken } from "@convex-dev/auth/react";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { api } from "@convex/_generated/api";
import { claimAutoReload } from "@/components/error/recovery";
import { useIdleClock } from "@/hooks/useIdleClock";
import { useLeave } from "@/hooks/useLeave";
import { idleFor } from "@/lib/auth/idleClock";
import { keepsSession, stopKeeping } from "@/lib/auth/keepSignedIn";
import { currentPage, loginHrefFor } from "@/lib/auth/returnTo";
import { sessionIsOver } from "@/lib/auth/sessionOver";
import { dropSignOutNote, OUT_PARAM, reasonForLostSession, sessionOf, signOutNote } from "@/lib/auth/signedOut";
import { useAuthContext } from "@/lib/contexts/AuthContext";
import { inBackground } from "@/lib/saveGuard";
import { MS_PER_MINUTE } from "@/lib/time";
import { toast } from "@/lib/toast";
import { SessionBox } from "./SessionBox";

/** The server hears this often that the account is in use. */
const HEARTBEAT_MS = 5 * MS_PER_MINUTE;
/** Signing a session out is started this many times before the page says it couldn't. */
const MOST_TRIES = 3;
/** Between asking about a session our database no longer opens and asking again, or loading the page again. */
const ASK_AGAIN_MS = 5_000;

/**
 * Keeps a signed-in tab honest about its session, in the app's layout:
 * - 30 minutes without activity in any tab signs the person out, after a two-minute warning (useIdleClock), and so does
 *   opening the app again after them (openIdleClock), unless they ticked "Keep me signed in" for this session (keepSignedIn.ts), which never holds for the admin account;
 * - a session ended somewhere else (another tab, a password reset, a locked account) takes this tab to sign-in with the
 *   reason, and back to the same page after. In this browser the library drops the token once a session is truly over;
 *   on another device the database says so first, and our server is asked before anyone is sent away;
 * - a sign-out that had no connection is finished on the next load, before anything of the account shows.
 */
export function SessionKeeper() {
  const token = useAuthToken();
  const { leavingWhy, beginSignOut } = useAuthContext();
  const leave = useLeave();
  const recordActivity = useMutation(api.users.recordActivity);
  const session = useRef<string | null | undefined>(undefined);
  const wasIn = useRef(false);
  const signedIn = token !== null && leavingWhy === null;
  // Null until this session's own answer is read.
  const [asked, setAsked] = useState<boolean | null>(null);
  const admin = useQuery(api.users.isAdmin, asked && signedIn ? {} : "skip");
  const kept = asked === true && admin?.isAdmin === false;
  // Nobody is signed out or kept before the server has said whether it's the admin's account.
  const known = asked === false || (asked === true && admin !== undefined);
  useEffect(() => {
    if (admin?.isAdmin) stopKeeping();
  }, [admin]);

  const ended = useCallback(
    (page: string) => {
      if (!wasIn.current) return;
      wasIn.current = false;
      const out = reasonForLostSession(session.current ?? null, signOutNote());
      stopKeeping();
      // What's half-typed stays in this tab for the same person, whichever way the session ended (lib/forms/caseDraft.ts).
      beginSignOut("idle");
      window.location.assign(loginHrefFor(page, { [OUT_PARAM]: out }));
    },
    [beginSignOut],
  );

  useEffect(() => {
    if (leavingWhy) {
      // This tab is signing out itself, and says its own reason.
      wasIn.current = false;
      return;
    }
    if (token) {
      const held = sessionOf(token);
      const isNew = held !== session.current;
      session.current = held;
      wasIn.current = true;
      if (isNew) setAsked(keepsSession(held));
      const note = signOutNote();
      if (!isNew || !held || note?.session !== held) return;
      if (note.tries < MOST_TRIES) {
        void leave(note.why);
        return;
      }
      dropSignOutNote();
      toast.error("You're still signed in: signing out didn't reach our server. Try again.");
      return;
    }
    ended(currentPage());
  }, [token, leavingWhy, leave, ended]);

  // Asked only once the database has taken the token: an answer from before that says no to everybody.
  const { isAuthenticated: taken } = useConvexAuth();
  const refused = useQuery(api.auth.isAuthenticated, signedIn && taken ? {} : "skip") === false;
  useEffect(() => {
    if (!refused) return;
    const page = currentPage();
    let watching = true;
    void (async () => {
      while (watching) {
        const over = await sessionIsOver();
        // Even if the page has moved on to sign-in by itself: this says why.
        if (over) return ended(page);
        await new Promise((next) => setTimeout(next, ASK_AGAIN_MS));
        // Signed in again in another tab, whose session hasn't reached this one.
        if (watching && over === false && claimAutoReload()) return window.location.reload();
      }
    })();
    return () => {
      watching = false;
    };
  }, [refused, ended]);

  // A page brought back whole by the Back button may show an account that has since signed out.
  useEffect(() => {
    const restored = (e: PageTransitionEvent) => e.persisted && window.location.reload();
    window.addEventListener("pageshow", restored);
    return () => window.removeEventListener("pageshow", restored);
  }, []);

  useEffect(() => {
    if (!signedIn) return;
    // A tab kept open for days isn't use: only something done since the last beat is.
    const beat = () => {
      if (!kept || idleFor(Date.now()) <= HEARTBEAT_MS) void inBackground(recordActivity()).catch(() => {});
    };
    beat();
    const every = setInterval(beat, HEARTBEAT_MS);
    return () => clearInterval(every);
  }, [signedIn, kept, recordActivity]);

  const held = useMemo(() => sessionOf(token), [token]);
  const { secondsLeft, stay } = useIdleClock({ enabled: signedIn && known, session: held, kept, onOver: useCallback(() => void leave("idle"), [leave]) });

  return <SessionBox secondsLeft={secondsLeft} leaving={leavingWhy} onStay={stay} onSignOut={() => void leave("chosen")} />;
}
