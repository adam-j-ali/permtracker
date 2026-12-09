"use client";

import { useMutation } from "convex/react";
import { api } from "@convex/_generated/api";
import { RoadNumberForm } from "@/components/dashboard/RoadNumberForm";
import { useCarriedNumber } from "@/hooks/useCarriedDates";
import { carriedNumberNoun, forgetCarriedNumber } from "@/lib/carriedCase";
import { handleOperationError } from "@/lib/errors";
import { toast } from "@/lib/toast";
import { KeepWhole } from "@/components/ui/keep-whole";

/**
 * Setup for the person a case is about: one box for any number from their own case (a PERM case, a wage request or a
 * USCIS receipt), the same box as on their green card home (RoadNumberForm, convex/myRoad.ts). It lands on its step of
 * their one road, its dates fill in on their own, and its alert goes to the account's address. Then setup's last step,
 * which offers the tour of their green card home.
 *
 * A number they looked up and chose "Save it to my road" for (src/lib/carriedCase.ts) is in the box already, a
 * receipt's form with it when the lookup knew it, so adding it is one press.
 *
 * Nothing here sends the person out of the app: adding and skipping both go on where they are, and the employer search
 * opens in a new tab so setup stays put.
 */
export function OwnCaseStep() {
  const finish = useMutation(api.onboarding.updateOnboardingStep);
  const { carried, key } = useCarriedNumber();

  /** On to setup's last step, the tour's offer, in the app; a failure here mustn't trap the person. */
  const done = async () => {
    try {
      await finish({ step: "completion" });
    } catch (error) {
      handleOperationError(error, {
        userMessage: "Couldn't save your onboarding step.",
        context: { operation: "ownCase.finish" },
        silent: true,
      });
    }
  };

  return (
    <div className="flex flex-col items-center px-2">
      <h2 className="mb-1 text-center font-heading text-2xl font-bold sm:text-3xl">Add your case</h2>{" "}
      <p className="mb-6 max-w-md text-center text-base text-muted-foreground">
        {carried ? (
          <KeepWhole>{`The ${carriedNumberNoun(carried)} you looked up is in the box. Add it now, and the rest any time from your home.`}</KeepWhole>
        ) : (
          <KeepWhole>
            {"Any number from your case: your PERM case (G-100-…), your wage request (P-100-…) or a USCIS receipt " +
              "from your I-797 notice. Add one now, and the rest any time from your home."}
          </KeepWhole>
        )}
      </p>{" "}
      <RoadNumberForm
        key={key}
        initialNumber={carried?.number ?? ""}
        initialForm={carried?.form ?? null}
        submitLabel="Add my case"
        className="w-full max-w-md"
        onAdded={(message) => {
          toast.success(message);
          forgetCarriedNumber();
          void done();
        }}
        onStarted={async () => {
          // Setup ends here; the home then asks for the dates step by step, and the number whenever it's found.
          toast.success("Your road is ready. Add the dates you know on My case, and the number whenever you find it.");
          await done();
        }}
      />{" "}
      <div className="mt-6 flex w-full max-w-md flex-col items-center gap-1 text-center text-sm">
        <a
          href="/case-search"
          target="_blank"
          rel="noopener noreferrer"
          className="link inline-flex min-h-[44px] items-center"
        >
          Or find the case by your employer&apos;s name
          <span className="sr-only"> (opens in a new tab)</span>
        </a>{" "}
        <button
          type="button"
          onClick={() => void done()}
          className="inline-flex min-h-[44px] items-center text-muted-foreground underline underline-offset-2 hover:text-foreground"
        >
          Skip for now
        </button>
      </div>
    </div>
  );
}
