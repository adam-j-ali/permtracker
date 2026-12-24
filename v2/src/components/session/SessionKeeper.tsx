"use client";

import { useAuthToken } from "@convex-dev/auth/react";
import { useMutation } from "convex/react";
import { useCallback, useEffect, useRef } from "react";

import { api } from "@convex/_generated/api";
import { useIdleClock } from "@/hooks/useIdleClock";
import { useLeave } from "@/hooks/useLeave";
import { currentPage, loginHrefFor } from "@/lib/auth/returnTo";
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

/**
 * Keeps a signed-in tab honest about its session, in the app's layout:
 * - 30 minutes without activity in any tab signs the person out, after a two-minute warning (useIdleClock);
 * - a session ended somewhere else (another tab, a password reset, a locked account) takes this tab to sign-in with the
 *   reason, and back to the same page after. The library drops the token only once a session is truly over;
 * - a sign-out that had no connection is finished on the next load, before anything of the account shows.
 */
export function SessionKeeper() {
  const token = useAuthToken();
  const { leavingWhy, beginSignOut } = useAuthContext();
  const leave = useLeave();
  const recordActivity = useMutation(api.users.recordActivity);
  const session = useRef<string | null>(null);
  const wasIn = useRef(false);
  const signedIn = token !== null && leavingWhy === null;

  useEffect(() => {
    if (leavingWhy) return;
    if (token) {
      const held = sessionOf(token);
      const isNew = held !== session.current;
      session.current = held;
      wasIn.current = true;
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
    if (!wasIn.current) return;
    wasIn.current = false;
    const out = reasonForLostSession(session.current, signOutNote());
    // What's half-typed stays in this tab for the same person, whichever way the session ended (lib/forms/caseDraft.ts).
    beginSignOut("idle");
    window.location.assign(loginHrefFor(currentPage(), { [OUT_PARAM]: out }));
  }, [token, leavingWhy, leave, beginSignOut]);

  // A page brought back whole by the Back button may show an account that has since signed out.
  useEffect(() => {
    const restored = (e: PageTransitionEvent) => e.persisted && window.location.reload();
    window.addEventListener("pageshow", restored);
    return () => window.removeEventListener("pageshow", restored);
  }, []);

  useEffect(() => {
    if (!signedIn) return;
    const beat = () => void inBackground(recordActivity()).catch(() => {});
    beat();
    const every = setInterval(beat, HEARTBEAT_MS);
    return () => clearInterval(every);
  }, [signedIn, recordActivity]);

  const { secondsLeft, stay } = useIdleClock({ enabled: signedIn, onOver: useCallback(() => void leave("idle"), [leave]) });

  return <SessionBox secondsLeft={secondsLeft} leaving={leavingWhy} onStay={stay} onSignOut={() => void leave("chosen")} />;
}
