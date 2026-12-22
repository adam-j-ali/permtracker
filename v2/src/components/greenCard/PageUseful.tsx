"use client";

import { useState } from "react";

import { analytics } from "@/lib/analytics";

const BOX =
  "inline-flex h-12 min-w-16 items-center justify-center border-2 border-foreground bg-card px-4 font-mono text-lg font-bold hover:bg-primary hover:text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * "Was this page useful?" at the foot of the green card home, in the rating boxes' look (AppReviewAsk). One tap counts
 * the answer and nothing else: no number, name or date goes with it.
 */
export function PageUseful() {
  const [answered, setAnswered] = useState(false);
  const answer = (useful: "yes" | "no") => {
    analytics.capture("green_card_useful", { useful });
    setAnswered(true);
  };
  return (
    <div className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-2 border-t-2 border-border pt-4">
      <p className="text-base font-semibold" role="status">
        {answered ? "Thanks for telling us." : "Was this page useful?"}
      </p>{" "}
      {answered ? null : (
        <div className="flex gap-2">
          <button type="button" onClick={() => answer("yes")} className={BOX}>
            Yes
          </button>{" "}
          <button type="button" onClick={() => answer("no")} className={BOX}>
            No
          </button>
        </div>
      )}
    </div>
  );
}
