"use client";

import { IntentLink } from "@/components/ui/intent-link";
import { useState } from "react";

import { buttonVariants } from "@/components/ui/button";
import { analytics } from "@/lib/analytics";

/**
 * The one question a public page asks about itself, in its last lines: one tap counts, and a no offers the way to say
 * what was missing. The signed-in app asks nothing here; its own box waits for a good moment (AppReviewAsk).
 */
export function PageUseful() {
  const [said, setSaid] = useState<"yes" | "no" | null>(null);
  const answer = (useful: "yes" | "no") => {
    setSaid(useful);
    analytics.capture("page_useful", { useful });
  };
  return (
    <div className="mt-3 flex min-h-11 flex-wrap items-center gap-x-3 gap-y-2 text-sm text-soft" data-page-useful>
      <p role="status">
        {said === null ? "Did this page answer your question?" : said === "yes" ? "Good to know, thank you." : "Thank you."}
        {said === "no" ? (
          <>
            {" "}
            <IntentLink href="/contact" className="link">
              Tell us what you were looking for
            </IntentLink>
          </>
        ) : null}
      </p>{" "}
      {said === null ? (
        <span className="flex gap-3">
          <button type="button" onClick={() => answer("yes")} className={buttonVariants({ variant: "outline", size: "sm", className: "min-h-11 min-w-14" })}>
            Yes
          </button>{" "}
          <button type="button" onClick={() => answer("no")} className={buttonVariants({ variant: "outline", size: "sm", className: "min-h-11 min-w-14" })}>
            No
          </button>
        </span>
      ) : null}
    </div>
  );
}
