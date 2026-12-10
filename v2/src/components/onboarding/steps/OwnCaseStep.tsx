"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { api } from "@convex/_generated/api";
import { RoadNumberForm } from "@/components/dashboard/RoadNumberForm";
import { useCarriedNumber } from "@/hooks/useCarriedDates";
import { carriedNumberNoun, forgetCarriedNumber } from "@/lib/carriedCase";
import { handleOperationError } from "@/lib/errors";
import { toast } from "@/lib/toast";
import { KeepWhole } from "@/components/ui/keep-whole";
import { cn } from "@/lib/utils";

/** What the person is working toward, and the numbers that fit it (myRoad.setGoal). */
const GOAL_CHOICES = [
  { goal: "perm", label: "A green card through a job", hint: "Your PERM case (G-100-…), your wage request (P-100-…) or a USCIS receipt from your I-797 notice." },
  { goal: "niw", label: "A green card on my own: NIW", hint: "Your I-140 receipt, from your I-797 notice." },
  { goal: "eb1a", label: "A green card on my own: EB-1A", hint: "Your I-140 receipt, from your I-797 notice." },
  { goal: "family", label: "A green card through family", hint: "Your I-130 receipt, from your I-797 notice." },
  { goal: "asylum", label: "Asylum", hint: "Add your I-589's dates on your case after this; any USCIS receipt goes here." },
  { goal: "h1b", label: "An H-1B", hint: "Your LCA number (I-200-…) or your I-129 receipt." },
] as const;
type Goal = (typeof GOAL_CHOICES)[number]["goal"];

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
  const setGoal = useMutation(api.myRoad.setGoal);
  const [goal, setPicked] = useState<Goal | null>(null);
  const pick = async (g: Goal) => {
    setPicked(g);
    // The road's kind first, so a self-petition, a family or an asylum case never shows PERM's steps.
    await setGoal({ goal: g }).catch(() => null);
  };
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
          <KeepWhole>{goal ? GOAL_CHOICES.find((c) => c.goal === goal)!.hint : "What are you working toward?"}</KeepWhole>
        )}
      </p>{" "}
      {!carried ? (
        <fieldset className="mb-6 w-full max-w-md">
          <legend className="sr-only">What are you working toward?</legend>{" "}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 [&>*]:min-w-0">
            {GOAL_CHOICES.map((c) => (
              <button
                key={c.goal}
                type="button"
                aria-pressed={goal === c.goal}
                onClick={() => void pick(c.goal)}
                className={cn(
                  "min-h-11 border-2 px-3 py-2 text-left text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  goal === c.goal ? "border-foreground bg-primary text-primary-foreground" : "border-input bg-card hover:border-foreground",
                )}
              >
                <KeepWhole>{c.label}</KeepWhole>
              </button>
            ))}
          </div>
        </fieldset>
      ) : null}{" "}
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
