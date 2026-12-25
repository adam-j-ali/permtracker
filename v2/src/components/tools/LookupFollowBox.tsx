import type { ReactNode } from "react";
import { PathIcon } from "@phosphor-icons/react/ssr";

import { OwnCaseSwap } from "@/components/tools/OwnCaseSwap";
import { SaveToRoadLinks } from "@/components/tools/SaveToRoadLinks";
import { KeepWhole } from "@/components/ui/keep-whole";
import type { CarriedNumber } from "@/lib/carriedCase";
import { cn } from "@/lib/utils";
import { SECTION_TITLE } from "@/lib/pageTitle";

/** What a lookup was for: a PERM case, a wage request, a USCIS receipt, or a USCIS receipt block. */
export type LookupKind = "perm" | "pwd" | "receipt" | "block";

const NOUN: Record<LookupKind, string> = { perm: "case", pwd: "wage request", receipt: "receipt", block: "block" };

/**
 * What a free account does with the number, in a reader's words. Each clause is what convex/myRoad.ts does today:
 * the number lands on its step and its dates fill in; a PERM case's DOL watch and a receipt's USCIS alert start with
 * it. The alert is promised only where the result has one to offer: never for a wage request (the road starts none
 * for it), and never for a decided case, which won't move again.
 */
const ROAD: Record<LookupKind, { title: string; lead: string; alert: string | null }> = {
  perm: {
    title: "Keep it on your green card road",
    lead: "In a free account it goes on the PERM step of your road, and its dates fill in on their own.",
    alert: "You get an email when DOL moves it.",
  },
  pwd: {
    title: "Keep it on your green card road",
    lead: "In a free account it goes on its step of your road, and its dates fill in on their own.",
    alert: null,
  },
  receipt: {
    title: "Keep it on your green card road",
    lead: "In a free account it goes on its step of your road, and its dates fill in on their own.",
    alert: "You get an email when USCIS moves it.",
  },
  block: {
    title: "Keep your own receipt on your road",
    lead: "In a free account, add your own receipt from this block to your green card road, and its dates fill in on their own.",
    alert: "You get an email when USCIS moves it.",
  },
};

/**
 * The box every lookup result ends with, once: two ways to keep up with the number, side by side, one above the other
 * on a phone.
 *
 * THE EMAIL HALF IS THE RESULT'S OWN ALERT FORM (CaseAlertForm, UscisWatchForm, BlockFollowForm), passed in, never a
 * form of this box's own: one alert per kind of number, with its double opt-in and its server's words. It needs no
 * account. A result with nothing left to email about (a decided case) passes none, and the road stands alone.
 *
 * THE ROAD HALF IS "SAVE IT TO MY ROAD": sign-up on the waiting side with the number carried
 * (src/lib/carriedCase.ts), so setup's number box starts with it. A visitor who's signed in is sent past sign-up to
 * the dashboard, where the number waits beside "Add to my road" (CarriedNumberCard). A number the road can't hold
 * (an LCA, an H-2 case, a wage request for a job that isn't a PERM job) gets no road half.
 *
 * A NUMBER ALREADY ON THE SIGNED-IN READER'S CASE gets neither half: the box says so and opens the case (OwnCaseSwap).
 *
 * Colour by meaning: lime is the one primary action, the email form's button when there is one, else the road's.
 */
export function LookupFollowBox({
  kind,
  email = null,
  emailTitle,
  carried = null,
  road = true,
  number = carried?.number ?? null,
  ownExtras = null,
  id,
  className,
}: {
  kind: LookupKind;
  /** The result's own email alert for this kind of number, or null where there's nothing to email about. */
  email?: ReactNode;
  /** A heading for an email form that has none of its own (the block follow). */
  emailTitle?: string;
  /** The number "Save it to my road" carries: none for a block, where the person adds their own receipt. */
  carried?: CarriedNumber | null;
  /** False where the road can't hold this number. */
  road?: boolean;
  /** The number looked up, when `carried` doesn't hold it: on the reader's own case, the box opens that case. */
  number?: string | null;
  /** What stays in the box for a number already on the reader's case (its browser and Telegram choices). */
  ownExtras?: ReactNode;
  /** The box's anchor, where a page already links to its email alert by one. */
  id?: string;
  className?: string;
}) {
  if (!email && !road) return null;
  // An I-130's next number is the person's own to add: nothing here matches one case to another.
  const next = carried?.form === "I-130" ? "When your own I-485 receipt or NVC case number comes, add it there and it goes on the same road." : null;
  const words = ROAD[kind];
  const offer = (
    <>
      <h2 id="lookup-follow-heading" className={SECTION_TITLE}>
        Keep up with this {NOUN[kind]}
      </h2>{" "}
      <div className={cn("mt-5 grid grid-cols-1 gap-8 [&>*]:min-w-0", email && road ? "lg:grid-cols-[1.3fr_1fr] lg:gap-10" : "")}>
        {email ? (
          <div data-choice="email">
            {emailTitle ? (
              <>
                <h3 className="font-heading text-lg font-bold leading-snug">
                  <KeepWhole>{emailTitle}</KeepWhole>
                </h3>{" "}
              </>
            ) : null}
            <div className={emailTitle ? "mt-2" : undefined}>{email}</div>
          </div>
        ) : null}{" "}
        {road ? (
          <div
            data-choice="road"
            className={email ? "border-t-2 border-border pt-8 lg:border-l-2 lg:border-t-0 lg:pl-10 lg:pt-0" : "max-w-xl"}
          >
            <h3 className="flex items-start gap-2 font-heading text-lg font-bold leading-snug">
              <PathIcon className="mt-0.5 size-5 shrink-0 text-primary-text" weight="bold" aria-hidden="true" />{" "}
              <span>{words.title}</span>
            </h3>{" "}
            <p className="mt-1 text-base leading-relaxed">
              {[words.lead, email ? words.alert : null, carried ? "The number comes with you." : null, next].filter(Boolean).join(" ")}
            </p>{" "}
            <SaveToRoadLinks carried={carried} kind={kind} primary={!email} />
          </div>
        ) : null}
      </div>
    </>
  );
  return (
    <section
      id={id}
      aria-labelledby="lookup-follow-heading"
      data-lookup-follow={kind}
      className={cn("object mt-12 scroll-mt-28 p-5 sm:mt-16 sm:p-6 print:hidden", className)}
    >
      {number ? (
        <OwnCaseSwap number={number} noun={NOUN[kind]} headingId="lookup-follow-heading" extras={ownExtras}>
          {offer}
        </OwnCaseSwap>
      ) : (
        offer
      )}
    </section>
  );
}
