"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { liftTimeUp } from "@/lib/auth/timeUpBoot";
import { IDLE_CLOCK_KEY, IDLE_WARNING_MS, idleTimeLeft, noteActivity, onActivity, openIdleClock, startIdleClock } from "@/lib/auth/idleClock";

/**
 * This tab's reading of the shared idle clock (src/lib/auth/idleClock.ts): the seconds left while the warning shows, or
 * null. Every reading starts from the stored time, never from a timer's own count, so a tab that slept, was hidden or
 * missed another tab's activity is right the moment it looks.
 *
 * While the warning shows, only its own buttons answer it here: a nudged mouse doesn't. Doing something in another tab
 * does, and so does coming back to this one before the time is up.
 *
 * `kept` (src/lib/auth/keepSignedIn.ts): activity is still noted, and the time is never up.
 */
export function useIdleClock({ enabled, session, kept = false, onOver }: { enabled: boolean; session: string | null; kept?: boolean; onOver: () => void }): { secondsLeft: number | null; stay: () => void } {
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const over = useRef(onOver);
  useEffect(() => {
    over.current = onOver;
  }, [onOver]);
  const look = useRef(() => {});

  useEffect(() => {
    if (!enabled) return;
    if (kept) {
      openIdleClock(session, Date.now(), false);
      liftTimeUp();
      return onActivity(() => startIdleClock(Date.now()));
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    let warned = false;
    const read = () => {
      clearTimeout(timer);
      const left = idleTimeLeft(Date.now());
      if (left <= 0) {
        setSecondsLeft(null);
        over.current();
        return;
      }
      liftTimeUp();
      warned = left <= IDLE_WARNING_MS;
      setSecondsLeft(warned ? Math.ceil(left / 1000) : null);
      timer = setTimeout(read, warned ? left % 1000 || 1000 : left - IDLE_WARNING_MS);
    };
    look.current = read;

    const back = () => {
      if (document.visibilityState !== "visible") return;
      noteActivity(Date.now());
      read();
    };
    const elsewhere = (e: StorageEvent) => {
      if (e.key === IDLE_CLOCK_KEY || e.key === null) read();
    };
    const stop = onActivity(() => {
      if (!warned) noteActivity(Date.now());
      if (warned || idleTimeLeft(Date.now()) <= 0) read();
    });
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", read);
    window.addEventListener("storage", elsewhere);

    // Opening a page of the app is doing something, unless the time was up before it opened.
    openIdleClock(session, Date.now());
    read();

    return () => {
      clearTimeout(timer);
      look.current = () => {};
      stop();
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("focus", read);
      window.removeEventListener("storage", elsewhere);
      setSecondsLeft(null);
    };
  }, [enabled, session, kept]);

  const stay = useCallback(() => {
    // Pressed in the last second or after it: the time was up first.
    if (idleTimeLeft(Date.now()) > 0) startIdleClock(Date.now());
    look.current();
  }, []);

  return { secondsLeft, stay };
}
