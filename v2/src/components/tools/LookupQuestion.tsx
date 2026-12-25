"use client";

import { Fragment, useState } from "react";

import { choiceVariants } from "@/components/ui/choice";
import { analytics } from "@/lib/analytics";
import { cn } from "@/lib/utils";

/**
 * One optional question after a lookup: whose case this is. The Privacy Policy's Surveys paragraph names it: the answer
 * is counted with everyone else's through PostHog and is never joined to the case number looked up or to an email, so
 * the event carries the answer and where it was asked, nothing else. Nothing is kept in the browser: it's asked again
 * on the next lookup, and one tap or "Skip" puts it away.
 */

export const LOOKUP_ANSWERS = [
  { id: "self", label: "Me" },
  { id: "family", label: "Someone in my family" },
  { id: "client", label: "A client or an employee" },
  { id: "looking", label: "Just looking" },
] as const;

export type LookupAnswer = (typeof LOOKUP_ANSWERS)[number]["id"];

export function LookupQuestion({
  source,
  className,
}: {
  /** Which lookup asked: the page kind, never the number. */
  source: "perm-case" | "pwd-case" | "uscis-receipt";
  className?: string;
}) {
  const [state, setState] = useState<"asking" | "answered" | "skipped">("asking");
  if (state === "skipped") return null;

  function answer(id: LookupAnswer) {
    analytics.capture("lookup_question_answered", { question: "whose-case", answer: id, source });
    setState("answered");
  }

  return (
    <section aria-labelledby="lookup-question" className={cn("border-t-2 border-border pt-5", className)}>
      <h2 id="lookup-question" className="font-heading text-lg font-bold">
        Who is this case for?
      </h2>{" "}
      {state === "answered" ? (
        <p role="status" className="mt-2 text-base text-muted-foreground">
          Thanks. That helps us build what people waiting need.
        </p>
      ) : (
        <>
          <p className="mt-1 text-sm text-muted-foreground">One tap, optional. It isn&apos;t joined to this case number.</p>{" "}
          <div className="mt-3 flex flex-wrap gap-2">
            {LOOKUP_ANSWERS.map((a) => (
              <Fragment key={a.id}>
                {" "}
                <button type="button" onClick={() => answer(a.id)} className={cn(choiceVariants({ on: false }), "min-h-11")}>
                  {a.label}
                </button>
              </Fragment>
            ))}{" "}
            <button
              type="button"
              onClick={() => setState("skipped")}
              className="link inline-flex min-h-11 items-center px-2 text-sm"
            >
              Skip
            </button>
          </div>
        </>
      )}
    </section>
  );
}
