"use client";

/**
 * The Google button on the sign-in and sign-up pages. On a computer Google opens in its own window and this page waits
 * behind it (src/lib/auth/googleWindow.ts); everywhere else, and when the window is blocked, this page goes to Google
 * and comes back. Either way ends at the same address.
 */
import { useAuthActions } from "@convex-dev/auth/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { GOOGLE_UNFINISHED_TEXT, markGoogleStarted } from "@/lib/auth/googleAttempt";
import { googleWindowFits, LOCKED_PATH, openGoogleWindow, type GoogleWindow } from "@/lib/auth/googleWindow";
import { afterSignIn } from "@/lib/auth/returnTo";
import { toast } from "@/lib/toast";

/** A full load: the session is in cookies this page's own scripts haven't read. */
const load = (address: string) => window.location.assign(address);

export function useGoogleSignIn(kind: "login" | "signup", go: (address: string) => void = load) {
  const { signIn } = useAuthActions();
  const [connecting, setConnecting] = useState(false);
  /** Google is open in its own window. */
  const [waiting, setWaiting] = useState(false);
  const current = useRef<GoogleWindow | null>(null);
  useEffect(() => () => current.current?.stop(), []);

  /** Throws what the sign-in threw, for the page's own words. `here` keeps to this tab. */
  const start = useCallback(
    async ({ here = false }: { here?: boolean } = {}) => {
      const target = afterSignIn(kind);
      const fits = !here && googleWindowFits();
      if (fits) current.current?.letGo();
      else current.current?.stop();
      const opened = fits
        ? openGoogleWindow({
            onEnd: (outcome) => {
              setWaiting(false);
              if (outcome === "unfinished") {
                toast.error(GOOGLE_UNFINISHED_TEXT);
                return;
              }
              setConnecting(true);
              go(outcome === "locked" ? LOCKED_PATH : target);
            },
            onClosed: () => setWaiting(false),
          })
        : null;
      current.current = opened;
      setWaiting(false);
      setConnecting(true);
      try {
        if (opened && (await opened.toGoogle())) {
          setConnecting(false);
          setWaiting(true);
          return;
        }
        markGoogleStarted();
        await signIn("google", { redirectTo: target });
      } catch (error) {
        setConnecting(false);
        throw error;
      }
    },
    [go, kind, signIn],
  );

  return { start, connecting, waiting, setConnecting };
}
