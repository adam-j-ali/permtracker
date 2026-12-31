import type { ReactNode } from "react";
import { IntentLink } from "@/components/ui/intent-link";
import { CaseActions } from "@/components/cases/CaseActions";
import { VisaPetitionAnswer } from "@/components/cases/StepWindowAnswer";

import { caseStepHref } from "@/lib/cases/stepLink";
import { keepWhole } from "@/components/ui/keep-whole";
import { CardPicture } from "@/components/ui/page-picture";
import { RoadStations } from "./JourneyMap";
import { StepRows } from "./StepRows";
import type { RoadWindow } from "@/lib/caseRoadView";
import { seasonalSteps } from "@/lib/myCase/seasonalSteps";
import { CARD_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { useReaderDay } from "@/components/app/FirstReads";

/**
 * A worker's own H-2A, H-2B or CW-1 case at a glance: its two steps, its numbers, and its page for the rest. `compact`
 * is the home's, under the journey map, whose lane draws the steps and opens the case.
 */
export function SeasonalCard({
  c,
  title,
  compact = false,
  inList = false,
  window: w = null,
}: {
  c: Record<string, unknown> & { _id: string };
  title: string;
  compact?: boolean;
  /** One card of a list with a heading of its own. */
  inList?: boolean;
  /** When the petition is likely decided, where nothing above the card says it. */
  window?: RoadWindow | null;
}): ReactNode {
  const today = useReaderDay();
  const H = inList ? "h3" : "h2";
  const heading = `seasonal-${c._id}`;
  const number = typeof c.h2CaseNumber === "string" ? c.h2CaseNumber : null;
  const receipt = typeof c.h2ReceiptNumber === "string" ? c.h2ReceiptNumber : null;
  if (compact) {
    const numbers = {
      certification: number ? { text: number, href: `/perm-case-status?case=${encodeURIComponent(number)}` } : null,
      petition: receipt ? { text: receipt, href: `/uscis-case-status?receipt=${encodeURIComponent(receipt)}` } : null,
    };
    return (
      <section aria-labelledby={heading} className="object object-mine p-5 sm:p-7">
        <h2 id={heading} className={SECTION_TITLE}>
          {keepWhole(title)}
        </h2>{" "}
        <StepRows rows={seasonalSteps(c).map((s) => ({ key: s.key, name: s.name, note: s.note, number: numbers[s.key] }))} />
      </section>
    );
  }
  const steps = seasonalSteps(c);
  const at = steps.findIndex((s) => s.state === "now");
  const step = steps[at] ?? steps[steps.length - 1]!;
  return (
    <section aria-labelledby={heading} className="object object-mine p-5 sm:p-7">
      <CardPicture name={at < 0 ? "certificate" : step.key === "certification" ? "crate" : "employer"} />{" "}
      <H id={heading} className={inList ? CARD_TITLE : SECTION_TITLE}>
        {keepWhole(title)}
      </H>{" "}
      <p className="mt-1 text-sm text-muted-foreground">{at >= 0 ? `Step ${at + 1} of ${steps.length}` : `${steps.length} of ${steps.length} steps done`}</p>{" "}
      <p className="mt-4 font-heading text-3xl font-bold leading-tight sm:text-4xl">{step.name}</p>{" "}
      <p className="mt-2 text-base text-muted-foreground">{step.note}</p>{" "}
      <VisaPetitionAnswer c={c} w={w} today={today} />{" "}
      <RoadStations steps={steps} label="Step by step" hrefFor={(key) => caseStepHref(c._id, key)} className="mt-5" />{" "}
      <dl className="mt-6 grid grid-cols-1 gap-x-8 gap-y-2 text-base sm:grid-cols-2">
        {number ? (
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b-2 border-border pb-2">
            <dt>Labor certification</dt>{" "}
            <dd>
              <IntentLink href={`/perm-case-status?case=${encodeURIComponent(number)}`} className="link inline-flex min-h-11 items-center font-mono text-sm" data-private>
                {number}
              </IntentLink>
            </dd>
          </div>
        ) : null}{" "}
        {receipt ? (
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b-2 border-border pb-2">
            <dt>Petition receipt</dt>{" "}
            <dd>
              <IntentLink href={`/uscis-case-status?receipt=${encodeURIComponent(receipt)}`} className="link inline-flex min-h-11 items-center font-mono text-sm" data-private>
                {receipt}
              </IntentLink>
            </dd>
          </div>
        ) : null}
      </dl>{" "}
      <CaseActions id={c._id} name={title} className="mt-6" />
    </section>
  );
}
