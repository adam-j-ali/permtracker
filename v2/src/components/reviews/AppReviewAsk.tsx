"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useMutation } from "convex/react";
import { XIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";

import { analytics } from "@/lib/analytics";
import { reviewUrlWithRating } from "@/lib/constants/externalLinks";

/** Hidden for this long after a tap or a close, so the ask never nags. */
const QUIET_MS = 120 * 24 * 60 * 60 * 1000;
const KEY = "pt-review-ask-quiet-until";

function quietNow(): boolean {
  try {
    return Number(window.localStorage.getItem(KEY) ?? 0) > Date.now();
  } catch {
    return false;
  }
}

function goQuiet(): void {
  try {
    window.localStorage.setItem(KEY, String(Date.now() + QUIET_MS));
  } catch {
    // Storage blocked: the ask shows again next visit, which is harmless.
  }
}

/**
 * The app's review ask: five numbered boxes at the foot of the home. A tap saves that score at once (stars only, one
 * per person), then opens the review form with it picked and the review marked as asked in the app (`from=app`,
 * convex/lib/reviewSources.ts), where words replace it. A tap or the close button quiets it for four months here.
 */
export function AppReviewAsk() {
  const tap = useMutation(api.siteReviews.tapFromApp);
  const [shown, setShown] = useState(false);
  useEffect(() => setShown(!quietNow()), []);
  if (!shown) return null;
  return (
    <section aria-labelledby="app-review-ask" className="border-2 border-border p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="app-review-ask" className="font-heading text-lg font-bold">
            How&apos;s PERM Tracker for you?
          </h2>{" "}
          <p className="mt-1 text-sm text-muted-foreground">Pick a number. One tap saves it, and the form it opens has room for a few words.</p>
        </div>{" "}
        <button
          type="button"
          onClick={() => {
            goQuiet();
            setShown(false);
          }}
          aria-label="Close the review ask"
          className="inline-flex size-11 shrink-0 items-center justify-center hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <XIcon aria-hidden="true" weight="bold" className="size-5" />
        </button>
      </div>{" "}
      <ol className="mt-4 flex flex-wrap gap-2" aria-label="Your rating, 1 to 5">
        {[1, 2, 3, 4, 5].map((n) => (
          <li key={n}>
            <Link
              href={reviewUrlWithRating(n, "app").replace("https://permtracker.app", "")}
              onClick={() => {
                goQuiet();
                analytics.capture("review_ask_tap", { from: "app", rating: n });
                // The tap counts on its own; a review written on the form replaces it (siteReviews.tapFromApp).
                void tap({ rating: n }).catch(() => {});
              }}
              aria-label={`${n} of 5`}
              className="inline-flex size-12 items-center justify-center border-2 border-foreground bg-card font-mono text-lg font-bold hover:bg-primary hover:text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {n}
            </Link>{" "}
          </li>
        ))}
      </ol>{" "}
      <p className="mt-2 flex max-w-[17rem] justify-between text-sm text-muted-foreground" aria-hidden="true">
        <span>Not good</span> <span>Very good</span>
      </p>
    </section>
  );
}
