import { BellRingingIcon } from "@phosphor-icons/react/ssr";

import { KeepWhole } from "@/components/ui/keep-whole";
import { articleFor } from "@/components/uscis/BlockStatusCard";
import { RoadTimeline } from "@/components/uscis/RoadTimeline";
import { CARD_TITLE } from "@/lib/pageTitle";
import { roadStops } from "@/lib/receiptStages";
import { CASE_STATUS_FILL } from "@/lib/statusTone";
import { SAMPLE_GROUP_TINT, SAMPLE_GROUP_WORD } from "@/lib/uscisSample";
import { receiptRoad } from "@/lib/uscisSteps";
import { addDaysToISO } from "@convex/lib/dateValidation";
import { longDate } from "@convex/lib/months";

/** The example's days before today: received, then fingerprints. A made-up case, said as one. */
const RECEIVED_AGO = 150;
const FINGERPRINTS_AGO = 122;

const FINGERPRINTS = "Case Was Updated To Show Fingerprints Were Taken";
const REVIEWED = "Case Is Being Actively Reviewed By USCIS";

/** What a receipt number brings, drawn as the answer itself: a made-up case of `form` on the timeline every real receipt
 *  gets. `statuses` are the form's usual ones, so a form without fingerprints shows a review instead. */
export function ExampleReceipt({
  today,
  form = "I-485",
  statuses,
  className,
}: {
  today: string;
  form?: string;
  statuses?: readonly string[];
  className?: string;
}) {
  const second = !statuses || statuses.includes(FINGERPRINTS) ? FINGERPRINTS : REVIEWED;
  const received = addDaysToISO(today, -RECEIVED_AGO);
  const taken = addDaysToISO(today, -FINGERPRINTS_AGO);
  const road = receiptRoad([
    { status: "Case Was Received", grp: "waiting", firstSeen: received, lastSeen: taken, uscOn: received },
    { status: second, grp: "waiting", firstSeen: taken, lastSeen: today, uscOn: taken },
  ]);
  if (!road) return null;
  return (
    <section aria-labelledby="example-receipt" className={className}>
      <div className="object p-5 sm:p-6">
        <h2 id="example-receipt" className={CARD_TITLE}>
          What your receipt shows you
        </h2>{" "}
        <p className="mt-1 text-base text-soft">
          <KeepWhole>{`An example: ${articleFor(form)} ${form} received ${longDate(received) ?? received}.`}</KeepWhole>
        </p>{" "}
        <p className={`mt-4 inline-flex items-center border-2 border-foreground px-3 py-1 text-base font-bold ${CASE_STATUS_FILL[SAMPLE_GROUP_TINT.waiting ?? "flat"]}`}>
          {SAMPLE_GROUP_WORD.waiting}
        </p>{" "}
        <RoadTimeline stops={roadStops(road, form)} />{" "}
        <p className="mt-4 flex items-center gap-2 text-base">
          <BellRingingIcon aria-hidden="true" weight="bold" className="size-5 shrink-0 text-primary-text" />{" "}
          <span>And an email when it changes.</span>
        </p>
      </div>
    </section>
  );
}
