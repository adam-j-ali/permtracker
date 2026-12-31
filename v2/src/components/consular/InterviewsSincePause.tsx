import { IntentLink } from "@/components/ui/intent-link";
import { PhonePart } from "@/components/ui/phone-part";
import { CalendarCheckIcon } from "@phosphor-icons/react/ssr";

import { BarRows, type BarRow } from "@/components/data/BarRows";
import { FigurePlate } from "@/components/tools/FigurePlate";
import { ListPages } from "@/components/ui/list-pages";
import type { SincePause, SincePausePost } from "@/lib/reportedSummary";
import { formatInt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { longDate, monthYear, shortDate } from "@convex/lib/months";

/** A day, or its month alone where the day isn't public already. */
const whenLong = (v: string) => (v.length === 7 ? monthYear(v) : longDate(v));
const whenShort = (v: string) => (v.length === 7 ? monthYear(v) : shortDate(v));

/**
 * "Has my consulate resumed?", from what people report: the regular immigrant visa interviews held since the pause
 * began, each consulate's newest day and how many (scripts/lib_reported_summary.py since_pause has the rule). People's
 * reports, never State's word, and every surface says so. One with fewer than three isn't listed, and with no consulate
 * at all nothing renders.
 */

const SOURCE = "People's own reports, posted publicly or shared here, unchecked. Never State's word.";
/** The bars' scale never falls under this many reports, so one report draws as one, not as the longest bar. */
const SCALE_FLOOR = 10;
const PAGE = 10;

const reportsText = (n: number) => `${formatInt(n)} report${n === 1 ? "" : "s"}`;

export function InterviewsSincePause({
  foldOnPhone = false,
  data,
  posts,
  className,
}: {
  data: SincePause | null;
  /** Every consulate State's tables list, slug to name: a consulate with no page here isn't named. */
  posts: readonly { slug: string; name: string }[];
  className?: string;
  /** On a phone the part is shut under its title until asked for. */
  foldOnPhone?: boolean;
}) {
  const names = new Map(posts.map((p) => [p.slug, p.name]));
  const listed = (data?.posts ?? []).filter((p) => names.has(p.post));
  if (!data || !listed.length) return null;
  const rows: BarRow[] = listed.map((p) => {
    const name = names.get(p.post)!;
    const first = p.count > 1 && p.first !== p.newest ? `, the first ${whenShort(p.first)}` : "";
    return {
      key: p.post,
      label: (
        <IntentLink href={`/consular-posts/${p.post}`} className="link">
          {name}
        </IntentLink>
      ),
      sub: `Newest ${whenLong(p.newest)}${first}`,
      value: p.count,
      text: reportsText(p.count),
      tone: "green",
      tip: `${name}\n${reportsText(p.count)} of an interview held since ${longDate(data.since)}\nNewest ${whenLong(p.newest)}\n${SOURCE}`,
    };
  });
  const top = Math.max(SCALE_FLOOR, ...listed.map((p) => p.count));
  const plate = (
    <FigurePlate
      title="Interviews people report since the pause"
      subject={`Since ${longDate(data.since)}`}
      caption="Each consulate where people report a regular immigrant visa interview since the pause began, with its newest day and how many reports. Only an interview that was held counts. A 221(g) re-review, a cancelled or moved appointment and a nonimmigrant visa don't. Neither does a possible second interview for a case refused under the 75-country pause. A consulate missing here may still be interviewing: it's listed once three people report one there."
      source={SOURCE}
      className={className}
    >
      <BarRows
        inline
        rows={rows}
        max={top}
        id="since-pause-rows"
        label="Regular immigrant visa interviews people report at each consulate since the pause"
      />{" "}
      {rows.length > PAGE ? (
        <ListPages listId="since-pause-rows" total={rows.length} perPage={PAGE} phonePerPage={PAGE} paramKey="since-pause" noun="consulates" />
      ) : null}
    </FigurePlate>
  );
  if (!foldOnPhone) return plate;
  return (
    <PhonePart title="Interviews people report since the pause" line={`${listed.length} ${listed.length === 1 ? "consulate has" : "consulates have"} people reporting interviews.`} className="max-sm:mt-3">
      {/* The closed title names the part, so the chart's own title band is for a screen reader. */}
      <div className="max-sm:[&>figure]:mt-4 max-sm:[&>figure>div:first-of-type]:sr-only">{plate}</div>
    </PhonePart>
  );
}

/** One consulate page's line, under the pause note: people report interviews here again, or nothing. */
export function SincePauseLine({ entry, className }: { entry: SincePausePost | null | undefined; className?: string }) {
  if (!entry) return null;
  const newest = entry.count > 1 && entry.newest !== entry.first ? `, the newest ${whenShort(entry.newest)}` : "";
  return (
    // A block, never a <p>, as the pause note above it.
    <div
      role="note"
      className={cn("flex items-start gap-2 border-l-4 border-data-good-ink bg-soft-good px-4 py-3 text-base leading-relaxed", className)}
    >
      <CalendarCheckIcon aria-hidden="true" weight="bold" className="mt-1 size-4 shrink-0 text-data-good-ink" />{" "}
      <span>
        <span className="font-bold">
          People here report interviews again since {whenLong(entry.first)} ({reportsText(entry.count)}
          {newest}).
        </span>{" "}
        <span className="text-sm text-muted-foreground">{SOURCE}</span>
      </span>
    </div>
  );
}
