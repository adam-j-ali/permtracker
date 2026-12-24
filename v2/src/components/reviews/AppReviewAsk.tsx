"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import { XIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import { useOnboardingOptional } from "@/components/onboarding/OnboardingProvider";
import { BoldPicture } from "@/components/ui/bold-picture";
import { ErrorBoundary } from "@/components/ui/error-boundary";
import { useFocusNext } from "@/components/ui/use-focus-next";
import { someoneIsAsking } from "@/hooks/useAskTurn";
import { analytics } from "@/lib/analytics";
import { reviewUrlWithRating } from "@/lib/constants/externalLinks";
import { useAuthContextOptional } from "@/lib/contexts/AuthContext";
import { readerToday } from "@/lib/readerToday";
import { GOOD_NEWS_EVENT } from "@/lib/reviews/goodNews";
import { goQuiet, isBusy, isFormPage, isTheMoment, keepAsk, mayAskAccount, readAsk, withDay, withShowing } from "@/lib/reviews/whenToAsk";
import { captureError } from "@/lib/sentry";

const TICK_MS = 1000;

const BUTTON = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * The app's one request for a rating: a small box above the chat button, once a visit, right after good news or on a
 * third day of use (lib/reviews/whenToAsk.ts). It isn't a dialog and never takes the cursor. A tap counts at once, one
 * per person, and thanks them in place; words written on the review form afterwards replace it.
 */
export function AppReviewAsk() {
  // The box is an extra: a failed read of it never touches the page.
  return (
    <ErrorBoundary fallback={<></>} onError={(error) => captureError(error, { operation: "AppReviewAsk" })}>
      <Ask />
    </ErrorBoundary>
  );
}

function Ask() {
  const path = usePathname();
  const onboarding = useOnboardingOptional();
  const leaving = useAuthContextOptional()?.isSigningOut ?? false;
  const settingUp = !onboarding || onboarding.isLoading || onboarding.showWizard || onboarding.showTour || onboarding.tourPhase !== null;

  const box = useRef<HTMLElement>(null);
  /** Over for this visit: closed, or never to be shown in it. */
  const [over, setOver] = useState(false);
  const [open, setOpen] = useState(false);
  const [due, setDue] = useState(false);
  const [busy, setBusy] = useState(false);
  const newsAt = useRef<number | null>(null);
  const secondsHere = useRef(0);
  const [rated, setRated] = useState<number | null>(null);

  // The account is asked about only at a moment that would otherwise show the box.
  const account = useQuery(api.siteReviews.askState, due && !open && !over ? {} : "skip");

  useEffect(() => {
    const onNews = () => {
      newsAt.current = Date.now();
    };
    window.addEventListener(GOOD_NEWS_EVENT, onNews);
    return () => window.removeEventListener(GOOD_NEWS_EVENT, onNews);
  }, []);

  useEffect(() => {
    secondsHere.current = 0;
  }, [path]);

  useEffect(() => {
    if (over || leaving) return;
    const tick = () => {
      if (document.visibilityState !== "visible") return;
      secondsHere.current += 1;
      const inUse = settingUp || someoneIsAsking() || isBusy(document, box.current);
      setBusy(inUse);
      if (open) return;
      const now = Date.now();
      const today = readerToday();
      const kept = readAsk();
      if (!kept) return;
      const record = withDay(kept.record, today);
      if (record !== kept.record && !keepAsk(record)) return;
      setDue(!inUse && isTheMoment({ now, today, path, quietUntil: kept.quietUntil, record, newsAt: newsAt.current, secondsHere: secondsHere.current }));
    };
    const id = window.setInterval(tick, TICK_MS);
    return () => window.clearInterval(id);
  }, [path, open, over, leaving, settingUp]);

  useEffect(() => {
    if (!due || open || over || !account) return;
    const now = Date.now();
    if (!mayAskAccount(account, now)) {
      if (account.rated) goQuiet(now);
      setOver(true);
      return;
    }
    const { record, quiet } = withShowing(withDay(readAsk()?.record ?? { days: 0, lastDay: "", shown: 0, shownOn: "" }, readerToday()), readerToday());
    // A browser that can't remember the showing would ask again on every page.
    if (!keepAsk(record)) return setOver(true);
    if (quiet) goQuiet(now);
    setOpen(true);
  }, [due, open, over, account]);

  // The thanks belongs to the page the tap was made on.
  const ratedOn = useRef(path);
  useEffect(() => {
    if (rated !== null && path !== ratedOn.current) setOver(true);
  }, [path, rated]);

  if (!open || over || leaving || busy || isFormPage(path)) return null;

  return (
    <AskBox
      ref={box}
      rated={rated}
      onRated={(n) => {
        ratedOn.current = path;
        setRated(n);
      }}
      onClose={() => {
        goQuiet();
        // The box held the cursor, so the page takes it back.
        if (box.current?.contains(document.activeElement)) document.getElementById("main-content")?.focus({ preventScroll: true });
        setOver(true);
      }}
    />
  );
}

function AskBox({
  ref,
  rated,
  onRated,
  onClose,
}: {
  ref: React.Ref<HTMLElement>;
  rated: number | null;
  onRated: (n: number) => void;
  onClose: () => void;
}) {
  const id = useId();
  const tap = useMutation(api.siteReviews.tapFromApp);
  const [saving, setSaving] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const thanks = useRef<HTMLParagraphElement>(null);
  const focusNext = useFocusNext();

  const rate = async (n: number) => {
    if (saving !== null) return;
    setSaving(n);
    setFailed(false);
    try {
      await tap({ rating: n });
      goQuiet();
      analytics.capture("review_ask_tap", { from: "app", rating: n });
      // The numbers go once one is pressed, so the thanks takes the focus they held.
      focusNext(() => thanks.current);
      onRated(n);
    } catch (error) {
      captureError(error, { operation: "AppReviewAsk.tap" });
      setFailed(true);
    } finally {
      setSaving(null);
    }
  };

  return (
    <section
      ref={ref}
      aria-labelledby={id}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
      // Above the chat button (56px and its gap), which itself sits above any bottom bar. Under dialogs and menus.
      className="fixed left-[calc(1rem_+_env(safe-area-inset-left,0px))] right-[calc(1rem_+_env(safe-area-inset-right,0px))] bottom-[calc(var(--bottom-bar-h,0px)_+_5.25rem_+_env(safe-area-inset-bottom,0px))] z-40 border-2 border-foreground bg-card shadow-hard sm:left-auto sm:w-88 md:right-[calc(1.5rem_+_env(safe-area-inset-right,0px))] md:bottom-[calc(var(--bottom-bar-h,0px)_+_5.75rem_+_env(safe-area-inset-bottom,0px))]"
    >
      <div className="flex items-stretch border-b-2 border-foreground">
        <BoldPicture name="stamp" className="flex w-16 shrink-0 items-center border-r-2 border-foreground p-1" />{" "}
        <h2 id={id} className="flex min-w-0 flex-1 items-center px-3 py-2 font-heading text-base font-bold leading-snug">
          How would you rate PERM Tracker?
        </h2>{" "}
        <button type="button" onClick={onClose} aria-label="Close the rating box" className={`inline-flex min-h-11 w-11 shrink-0 items-center justify-center hover:bg-accent ${BUTTON}`}>
          <XIcon aria-hidden="true" weight="bold" className="size-5" />
        </button>
      </div>{" "}
      <div className="p-3">
        {rated === null ? (
          <>
            <ol className="grid grid-cols-5 gap-2" aria-label="Your rating, 1 to 5">
              {[1, 2, 3, 4, 5].map((n) => (
                <li key={n}>
                  <button
                    type="button"
                    onClick={() => void rate(n)}
                    aria-busy={saving === n}
                    aria-label={`${n} of 5`}
                    className={`flex h-12 w-full items-center justify-center border-2 border-foreground bg-card font-mono text-lg font-bold hover:bg-primary hover:text-primary-foreground aria-busy:bg-primary aria-busy:text-primary-foreground ${BUTTON}`}
                  >
                    {n}
                  </button>{" "}
                </li>
              ))}
            </ol>{" "}
            <p className="mt-1.5 flex justify-between text-sm text-muted-foreground">
              <span>1 is not good</span> <span>5 is very good</span>
            </p>{" "}
            <p role="status" className={failed ? "mt-1.5 text-sm font-semibold text-destructive-text" : "sr-only"}>
              {failed ? "It didn't save. Try again." : ""}
            </p>
          </>
        ) : (
          <>
            <p ref={thanks} tabIndex={-1} role="status" className="text-base focus:outline-none">
              Thank you. Your {rated} of 5 is saved.
            </p>{" "}
            <Link
              href={reviewUrlWithRating(rated, "app").replace("https://permtracker.app", "")}
              prefetch={false}
              className="link inline-flex min-h-11 items-center text-base font-semibold"
            >
              Write a few words
            </Link>
          </>
        )}
      </div>
    </section>
  );
}
