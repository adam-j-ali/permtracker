import Link from "next/link";

import { openForms } from "@convex/lib/formTimeline";
import { shareTimelineHref, type TimelineRoad } from "@convex/lib/timelineShareRoads";
import { ShareTimelineOnTap } from "@/components/community/ShareTimelineOnTap";
import { KeepWhole } from "@/components/ui/keep-whole";
import { cn } from "@/lib/utils";

/**
 * "Add your dates", for one USCIS form, on every page about that form: its processing times, its case statuses, its
 * decisions, its offices. ONE part, so a form that starts being shared on its own (convex/lib/formTimeline.ts) is asked for
 * on all of them at once. It fills the one form and table every timeline goes to (convex/lib/timelineShareRoads.ts).
 */

/** The forms that are steps of a green card timeline. */
const STEPS: ReadonlySet<string> = new Set(["I-130", "I-140", "I-485", "I-765", "I-131", "I-129"]);
/** A form asked under "Other papers" of a green card timeline while its own form is closed, by the road that opens it. */
const PAPERS: ReadonlyMap<string, TimelineRoad | null> = new Map([
  ["I-751", { route: null, basis: "family" }],
  ["N-400", null],
]);

const TAKES = "It takes a minute, with no account and no case number, and we check each timeline before it counts.";

/** `greenCard`: the form is a step of a green card timeline too, so that way in is offered beside its own. */
type Ask = { road: TimelineRoad | null; words: string; greenCard?: boolean };

function askOf(form: string): Ask | null {
  const own = openForms().find((f) => f.form === form);
  if (own) return { road: { route: null, basis: own.id }, words: `Filed ${own.one}? Add its days. ${TAKES}`, greenCard: STEPS.has(form) };
  if (STEPS.has(form)) return { road: null, words: `Waiting on your ${form}, or decided? Add your dates. ${TAKES}` };
  const paper = PAPERS.get(form);
  if (paper === undefined) return null;
  return { road: paper, words: `Filed an ${form}? Add its days under Other papers, with at least one date from your green card. ${TAKES}` };
}

/** Whether a page about this form can ask for its dates. */
export const asksForDates = (form: string): boolean => form === "I-129F" || askOf(form) !== null;

export function ShareFormDates({
  form,
  office,
  className = "mt-6",
}: {
  /** The form's number: "N-400". */
  form: string;
  /** USCIS's code for the office whose page this is, filled in for the reader. */
  office?: string;
  className?: string;
}) {
  const box = cn("max-w-3xl text-base leading-relaxed text-soft", className);
  // A fiancé(e)'s dates go with the consulate's report, which asks for the I-129F's days too.
  if (form === "I-129F" && !openForms().some((f) => f.form === form)) {
    return (
      <p className={box}>
        <KeepWhole>{"Had your K-1 interview? "}</KeepWhole>
        <Link href="/consular-posts" className="link">
          Pick your consulate
        </Link>{" "}
        <KeepWhole>{"and add your I-129F's days with your report."}</KeepWhole>
      </p>
    );
  }
  const ask = askOf(form);
  if (!ask) return null;
  return (
    <div className={box}>
      <p>
        <KeepWhole>{ask.words}</KeepWhole>
        {ask.greenCard ? (
          <>
            {" On a green card case? "}
            <Link href={shareTimelineHref()} className="link">
              Add it to that timeline
            </Link>
          </>
        ) : null}
      </p>{" "}
      <ShareTimelineOnTap sharePath="/green-card-timelines" shareLabel="the green card timelines" road={ask.road} office={office} className="mt-2" />
    </div>
  );
}
