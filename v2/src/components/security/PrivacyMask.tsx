"use client";

/**
 * The privacy mask's wiring in the signed-in app (rules and state: src/lib/privacyMask.ts).
 *
 * - `usePrivacyMask` is the switch: Settings, the account menu and the shortcut all turn the mask through it. The
 *   page changes at once; the account's copy saves after, and a failed save leaves the page as the person asked.
 * - `PrivacyMask` sits once in the signed-in layout: it follows the account's saved switch (so turning it on in one
 *   browser masks every browser signed in), answers Alt+Shift+P, keeps the tab's title plain and tooltips off the
 *   hidden details, and shows a small note with a way out while the mask is on.
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { useMutation, useQuery } from "convex/react";
import { EyeSlashIcon } from "@phosphor-icons/react";
import { api } from "@convex/_generated/api";
import { useAuthContext } from "@/lib/contexts/AuthContext";
import { handleOperationError } from "@/lib/errors";
import {
  PRIVACY_MASK_SHORTCUT,
  isPrivacyMaskOn,
  isPrivacyMaskShortcut,
  liftPrivacyMaskFromPage,
  readCachedPrivacyMask,
  setPrivacyMask,
  subscribePrivacyMask,
  watchPrivateTitles,
  watchTabTitle,
} from "@/lib/privacyMask";

/** Whether the mask is on, for a part that must leave a detail out where CSS can't blur it (a native tooltip). */
export function usePrivacyMaskOn(): boolean {
  return useSyncExternalStore(subscribePrivacyMask, isPrivacyMaskOn, () => false);
}

export function usePrivacyMask(): { on: boolean; turn: (next: boolean) => Promise<void>; toggle: () => Promise<void> } {
  const on = usePrivacyMaskOn();
  const save = useMutation(api.users.updateUserProfile);

  const turn = useCallback(
    async (next: boolean) => {
      setPrivacyMask(next);
      try {
        await save({ privacyModeEnabled: next });
      } catch (error) {
        handleOperationError(error, {
          userMessage: next
            ? "The privacy mask is on here, but your account didn’t save it. Try again."
            : "The privacy mask is off here, but your account didn’t save it. Try again.",
          context: { operation: "privacyMask" },
        });
      }
    },
    [save],
  );

  const toggle = useCallback(() => turn(!isPrivacyMaskOn()), [turn]);

  return { on, turn, toggle };
}

// Before paint, so a page opened from a public one (where the boot script never ran) is masked from its first frame.
const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;

export function PrivacyMask() {
  const { isSigningOut } = useAuthContext();
  const profile = useQuery(api.users.currentUserProfile, isSigningOut ? "skip" : undefined);
  const { on, turn, toggle } = usePrivacyMask();
  // What screen readers hear after a switch: the note below appears silently on a reload.
  const [said, setSaid] = useState("");

  // This browser's copy first; the account's saved switch wins once it loads.
  useBeforePaint(() => {
    setPrivacyMask(readCachedPrivacyMask());
    return () => liftPrivacyMaskFromPage();
  }, []);

  const saved = profile === undefined || profile === null ? undefined : profile.privacyModeEnabled === true;
  const lastSaved = useRef<boolean | undefined>(undefined);
  useEffect(() => {
    if (saved === undefined || saved === lastSaved.current) return;
    lastSaved.current = saved;
    setPrivacyMask(saved);
  }, [saved]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isPrivacyMaskShortcut(e)) return;
      e.preventDefault();
      setSaid(isPrivacyMaskOn() ? "Privacy mask off." : "Privacy mask on. Client details are blurred.");
      void toggle();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle]);

  useEffect(() => {
    if (!on) return;
    const undoTitles = watchPrivateTitles(document.body);
    const undoTab = watchTabTitle(document);
    return () => {
      undoTitles();
      undoTab();
    };
  }, [on]);

  return (
    <>
      <p className="sr-only" aria-live="polite">
        {said}
      </p>
      {on ? (
        <div
          data-testid="privacy-mask-note"
          className="fixed bottom-[calc(1rem_+_env(safe-area-inset-bottom,0px))] left-[calc(1rem_+_env(safe-area-inset-left,0px))] z-40 flex items-center gap-2 border-2 border-foreground bg-foreground py-0.5 pl-3 pr-0.5 text-sm font-semibold text-background print:hidden"
        >
          <EyeSlashIcon className="size-5 shrink-0" aria-hidden="true" />
          <span>Privacy mask on</span>{" "}
          <button
            type="button"
            onClick={() => {
              setSaid("Privacy mask off.");
              void turn(false);
            }}
            aria-keyshortcuts={PRIVACY_MASK_SHORTCUT}
            className="min-h-11 px-3 underline underline-offset-4 hover:decoration-2 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-background"
          >
            Turn off
          </button>
        </div>
      ) : null}
    </>
  );
}
