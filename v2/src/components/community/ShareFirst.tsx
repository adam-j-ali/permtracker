"use client";

import { useEffect, useState, type ReactNode } from "react";

import { buttonVariants } from "@/components/ui/button";
import { ownKey } from "@/components/community/timelineClient";
import { keepWhole } from "@/components/ui/keep-whole";

/** Where a skip is remembered: only in this browser. */
const SKIP_KEY = "pt-cohort-detail-skip";

function skippedBefore(): boolean {
  try {
    return window.localStorage.getItem(SKIP_KEY) === "1";
  } catch {
    return false;
  }
}

/** Every ask on the page opens at once on one Skip. */
const opened = new Set<() => void>();

function skipDays(): void {
  try {
    window.localStorage.setItem(SKIP_KEY, "1");
  } catch {
    // A browser that keeps nothing asks again next visit; the skip still opens the detail now.
  }
  for (const open of opened) open();
}

/**
 * Whether people's reported days are open: for someone who has shared a timeline in this browser, or who skipped once.
 * Open until the browser says otherwise, so the server's page holds every figure.
 */
export function useDaysOpen(): readonly [boolean, () => void] {
  const [open, setOpen] = useState(true);
  useEffect(() => {
    setOpen(Boolean(ownKey()) || skippedBefore());
    const show = () => setOpen(true);
    opened.add(show);
    return () => void opened.delete(show);
  }, []);
  return [open, skipDays];
}

/**
 * The ask before the detail: each step's count shows at once, and its days and the newest reports open on sharing
 * your own dates or on Skip, one tap, never a wall. Nothing a search engine reads is held back: it sits in a result
 * drawn after a pick, or over figures the server has already drawn (ShareFirstGate).
 */
export function ShareFirst({ onSkip, shareHref = "#share" }: { onSkip: () => void; shareHref?: string }) {
  return (
    <div className="object mt-5 max-w-2xl p-5">
      <p className="font-heading text-lg font-bold">Share your dates to see how long each step took</p>{" "}
      <p className="mt-1 text-base leading-relaxed">
        {keepWhole("It takes a minute, with no account and no case number, and it's how these figures grow.")}
      </p>{" "}
      <div className="mt-4 flex flex-wrap gap-3">
        <a href={shareHref} className={buttonVariants()}>
          Add my dates
        </a>{" "}
        <button type="button" onClick={onSkip} className={buttonVariants({ variant: "outline" })}>
          Skip and show the days
        </button>
      </div>
    </div>
  );
}

/**
 * A page's reported days behind the same ask. The figures are in the page as served, for search engines and readers
 * without scripts; the browser then puts the ask in their place for someone who hasn't shared or skipped. `ask` off is
 * for a later part of the same section: it opens with the first one's ask and never repeats it.
 */
export function ShareFirstGate({ children, shareHref, ask = true }: { children: ReactNode; shareHref?: string; ask?: boolean }) {
  const [asked, skip] = useDaysOpen();
  const [embedded, setEmbedded] = useState(false);
  // Another site's embed of a page shows the figures: its readers have no form to fill in there.
  useEffect(() => setEmbedded(window.location.pathname.startsWith("/embed/")), []);
  const open = asked || embedded;
  return (
    <>
      {open || !ask ? null : <ShareFirst onSkip={skip} shareHref={shareHref} />}
      <div hidden={!open}>{children}</div>
    </>
  );
}
