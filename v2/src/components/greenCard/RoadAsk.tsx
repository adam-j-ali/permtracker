"use client";

import { useState, type ReactNode } from "react";
import { useMutation } from "convex/react";

import { useFirstQuery } from "@/components/app/FirstReads";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { roadAskOf, type OwnRoadCandidate, type RoadAskAnswer } from "@convex/lib/ownRoad";
import { greenCardKindName, nowStepLabel } from "@/lib/caseRoadView";
import { Button } from "@/components/ui/button";
import { KeepWhole } from "@/components/ui/keep-whole";
import { useAskTurn } from "@/hooks/useAskTurn";
import { handleOperationError } from "@/lib/errors";
import { CARD_TITLE } from "@/lib/pageTitle";
import { nonBlankString } from "@convex/lib/readValues";

type AskCase = OwnRoadCandidate & Record<string, unknown> & { _id: string };

/** The number that names a case on its row: the petition's receipt first, then PERM's, then the rest. */
function numberOf(c: AskCase): string | null {
  return nonBlankString(c.i140ReceiptNumber) ?? nonBlankString(c.i130ReceiptNumber) ?? nonBlankString(c.caseNumber) ?? nonBlankString(c.i485ReceiptNumber) ?? nonBlankString(c.i589ReceiptNumber);
}

/**
 * "Is this the case you're waiting on?", for an account whose cases carry no mark saying which is the person's own
 * (made before the waiting side, or from the case form). One case is asked about as itself, several are listed to
 * pick from; nothing is marked until the person answers, and "Not now" brings the question back a week later
 * (roadAskOf, myRoad.chooseRoad).
 */
export function RoadAsk({ cases }: { cases: readonly AskCase[] }): ReactNode {
  const profile = useFirstQuery(api.users.currentUserProfile);
  const choose = useMutation(api.myRoad.chooseRoad);
  const answer = useMutation(api.myRoad.answerRoadAsk);
  const [saving, setSaving] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  // Read once per render from the reader's clock: the week after "Not now" is the only thing it decides.
  const [now] = useState(() => Date.now());

  const asked = (profile?.roadAsk ?? undefined) as RoadAskAnswer | undefined;
  const ask = roadAskOf(cases, asked, now);
  const open = profile !== undefined && ask.kind !== "none";
  // First in the page's line of questions: every number the person adds lands on the case picked here.
  const { marker, mine } = useAskTurn(open, 0);
  if (profile === undefined || ask.kind === "none") return null;

  const run = async (key: string, act: () => Promise<{ ok: boolean; message: string }>) => {
    if (saving) return;
    setSaving(key);
    setRefusal(null);
    try {
      const r = await act();
      if (!r.ok) setRefusal(r.message);
    } catch (error) {
      handleOperationError(error, { userMessage: "Couldn't save that answer.", context: { operation: "roadAsk" }, silent: true });
      setRefusal("Couldn't save that answer. Check your connection and try again.");
    } finally {
      setSaving(null);
    }
  };
  const pick = (c: AskCase) => run(c._id, () => choose({ caseId: c._id as Id<"cases"> }));
  const one = ask.kind === "one";

  return (
    <>
      <span ref={marker} hidden />
      {mine ? (
        <section aria-labelledby="road-ask-heading" className="border-2 border-foreground bg-card p-5 shadow-hard sm:p-6">
          <h2 id="road-ask-heading" className={CARD_TITLE}>
            {one ? "Is this the case you're waiting on?" : "Which of these is the case you're waiting on?"}
          </h2>{" "}
          <p className="mt-1 max-w-2xl text-base text-muted-foreground">
            Every number you add lands on the case you pick, and your weekly email follows it.
          </p>{" "}
          <ul className="mt-4 grid grid-cols-1 gap-3 [&>*]:min-w-0">
            {ask.cases.map((c) => (
              <li key={c._id} className="flex flex-col gap-3 border-2 border-foreground bg-background p-4 sm:flex-row sm:items-center sm:justify-between">
                <CaseLine c={c} />{" "}
                {one ? null : (
                  <Button variant="outline" className="min-h-11 shrink-0" disabled={saving !== null} aria-busy={saving === c._id} onClick={() => pick(c)}>
                    This one
                  </Button>
                )}
              </li>
            ))}
          </ul>{" "}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            {one ? (
              <Button className="min-h-11" disabled={saving !== null} aria-busy={saving === ask.cases[0]!._id} onClick={() => pick(ask.cases[0]!)}>
                Yes, it&apos;s mine
              </Button>
            ) : null}{" "}
            <Button variant="outline" className="min-h-11" disabled={saving !== null} aria-busy={saving === "later"} onClick={() => run("later", () => answer({ answer: "later" }))}>
              Not now
            </Button>{" "}
            <button
              type="button"
              disabled={saving !== null}
              onClick={() => run("none", () => answer({ answer: "none" }))}
              className="inline-flex min-h-11 items-center text-base text-muted-foreground underline underline-offset-2 hover:text-foreground disabled:opacity-60"
            >
              {one ? "It's someone else's" : "None of these"}
            </button>
          </div>{" "}
          <p role="status" aria-live="polite" className="mt-2 text-sm empty:mt-0">
            {saving ? "Saving..." : refusal ? <span className="text-destructive-text">{refusal}</span> : null}
          </p>
        </section>
      ) : null}
    </>
  );
}

/** One case on the question: its kind and where it stands, then the employer and number it names (masked when the
 * screen-sharing mask is on). */
function CaseLine({ c }: { c: AskCase }): ReactNode {
  const step = nowStepLabel(c as never);
  const employer = nonBlankString(c.employerName);
  const number = numberOf(c);
  return (
    <div className="min-w-0">
      <p className="font-heading text-lg font-bold">
        <KeepWhole>{greenCardKindName(c.caseBasis, c.otherForm)}</KeepWhole>
      </p>{" "}
      {step ? (
        <p className="text-base">
          <KeepWhole>{step}</KeepWhole>
        </p>
      ) : null}{" "}
      {employer || number ? (
        <p className="text-base text-muted-foreground">
          {employer ? <span data-private>{employer}</span> : null}
          {employer && number ? ", " : null}
          {number ? (
            <span data-private className="font-mono">
              {number}
            </span>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}
