import { BellRingingIcon } from "@phosphor-icons/react/ssr";

import { KeepWhole } from "@/components/ui/keep-whole";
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

/** What a receipt number brings, drawn as the answer itself: a made-up I-485 on the timeline every real receipt gets. */
export function ExampleReceipt({ today, className }: { today: string; className?: string }) {
  const received = addDaysToISO(today, -RECEIVED_AGO);
  const taken = addDaysToISO(today, -FINGERPRINTS_AGO);
  const road = receiptRoad([
    { status: "Case Was Received", grp: "waiting", firstSeen: received, lastSeen: taken, uscOn: received },
    { status: "Case Was Updated To Show Fingerprints Were Taken", grp: "waiting", firstSeen: taken, lastSeen: today, uscOn: taken },
  ]);
  if (!road) return null;
  return (
    <section aria-labelledby="example-receipt" className={className}>
      <div className="object p-5 sm:p-6">
        <h2 id="example-receipt" className={CARD_TITLE}>
          What your receipt shows you
        </h2>{" "}
        <p className="mt-1 text-base text-soft">
          <KeepWhole>{`An example: an I-485 received ${longDate(received) ?? received}.`}</KeepWhole>
        </p>{" "}
        <p className={`mt-4 inline-flex items-center border-2 border-foreground px-3 py-1 text-base font-bold ${CASE_STATUS_FILL[SAMPLE_GROUP_TINT.waiting ?? "flat"]}`}>
          {SAMPLE_GROUP_WORD.waiting}
        </p>{" "}
        <RoadTimeline stops={roadStops(road, "I-485")} />{" "}
        <p className="mt-4 flex items-center gap-2 text-base">
          <BellRingingIcon aria-hidden="true" weight="bold" className="size-5 shrink-0 text-primary-text" />{" "}
          <span>And an email when it changes.</span>
        </p>
      </div>
    </section>
  );
}
