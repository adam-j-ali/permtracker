import { ContactOutcomes } from "@/components/community/TimelineBoard";
import { keepWhole } from "@/components/ui/keep-whole";
import { IntentLink } from "@/components/ui/intent-link";
import { formatAsOf } from "@/lib/dolFormat";
import { softFail } from "@/lib/softRead";
import { boardDay, fetchTimelineBoard, type TimelineBoard } from "@/lib/timelineBoard";

/** An article's own window, in seconds; the timelines' build refreshes the page sooner. */
const REVALIDATE_S = 21_600;
const TIMELINES = "/green-card-timelines#contacts-h";
/** Fewer contacts than this say nothing about what usually happens. */
const ENOUGH = 5;

/**
 * What people who shared a timeline saw after contacting USCIS, for an article: the same list the timelines page
 * shows, with the day it was read.
 *
 *   <ContactOutcomesNow />
 */
export async function ContactOutcomesNow() {
  const board = await fetchTimelineBoard(REVALIDATE_S).catch(softFail<TimelineBoard | null>("ContactOutcomesNow.board", null));
  const outcomes = board?.contacts ?? [];
  if (outcomes.reduce((n, o) => n + o.reported, 0) < ENOUGH) {
    return (
      <p className="my-6 text-base text-muted-foreground">
        {board ? "Too few shared timelines list a contact with USCIS to show what came of them. " : "What people reported can't be read right now. "}
        <IntentLink href={TIMELINES} className="link font-bold">
          {board ? "Add yours to the timelines" : "See the green card timelines"}
        </IntentLink>
        .
      </p>
    );
  }
  return (
    <figure className="not-prose prose-reset my-8" data-source-kind="measured">
      <ContactOutcomes outcomes={outcomes} />{" "}
      <figcaption className="mt-3 text-sm leading-relaxed text-muted-foreground">
        {keepWhole(`Timelines shared on this site, read ${formatAsOf(boardDay())}. `)}
        <IntentLink href={TIMELINES} className="link">
          Add yours
        </IntentLink>
        .
      </figcaption>
    </figure>
  );
}
