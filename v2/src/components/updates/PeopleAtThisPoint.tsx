"use client";

import { BarRows, type BarRow } from "@/components/data/BarRows";
import { RequestFailed } from "@/components/tools/RequestFailed";
import { Fold } from "@/components/ui/fold";
import { IntentLink } from "@/components/ui/intent-link";
import { KeepWhole } from "@/components/ui/keep-whole";
import { usePublicQuery } from "@/hooks/usePublicQuery";
import { formatInt } from "@/lib/format";
import { betweenWords, monthReached, nearestQuery, nextWords, updatesHref, type NearestUpdates } from "@/lib/updateFigures";
import { groupWords } from "@/lib/updateGroups";
import type { UpdatesPoint } from "@/lib/uscis/updatesPoint";
import { cn } from "@/lib/utils";
import { daysBetween, easternDay } from "@convex/lib/time";
import reported from "../../../scripts/data/reported_steps.json";

const STAGE: Record<string, string> = reported.updateStages;
/** How many steps that came next are listed; the rest are behind the link. */
const NEXT_SHOWN = 3;

const count = (n: number, one: string) => `${formatInt(n)} ${n === 1 ? one : `${one}s`}`;

/** The person's count beside the middle half of everyone's. */
function eachRows(mine: number, per: { p25: number; median: number; p75: number }, whose: "own" | "firm"): BarRow[] {
  const typical: BarRow = { key: "typical", label: "Typical", value: per.median, text: formatInt(per.median), sub: `Half noted ${formatInt(per.p25)} to ${formatInt(per.p75)}`, tone: "blue" };
  return mine > 0 ? [{ key: "theirs", label: whose === "own" ? "You" : "This case", value: mine, text: formatInt(mine), tone: "primary" }, typical] : [typical];
}

/**
 * What other people at the same point saw, under a case's own account updates: how many had had one by now, how many
 * each, how far apart, and what came next, for the closest group with enough people. Read when it's shown. It never says
 * a day the next one will come, and a group too small says nothing.
 */
export function PeopleAtThisPoint({
  point,
  whose = "own",
  headingAs: H = "h4",
  className,
}: {
  point: UpdatesPoint;
  whose?: "own" | "firm";
  headingAs?: "h3" | "h4";
  className?: string;
}) {
  const got = usePublicQuery<NearestUpdates | { group: null; figures: null }>(`/api/updates?${nearestQuery(point.at)}`);
  if (got.failed) return <RequestFailed what="what other people saw" failure={got.failure} onRetry={got.retry} className={cn("mt-4", className)} />;
  const { group, figures: f } = got.data ?? { group: null, figures: null };
  if (!group || !f) return null;
  const own = whose === "own";
  const mine = point.lines.length;
  const month = monthReached(f.byMonth, point.days);
  const since = point.lines[0] ? daysBetween(point.lines[0].on, easternDay()) : null;
  const next = f.next.filter((n) => !point.reached.has(n.step)).slice(0, NEXT_SHOWN);
  const words = groupWords(group);
  const between = betweenWords(f.between, point.reached);
  return (
    <section aria-label="People at this point" data-people-here="" className={cn("mt-4 max-w-lg border-t-2 border-border pt-3", className)}>
      <H className="text-base font-semibold">People at this point</H>{" "}
      <p className="text-sm text-muted-foreground">
        <KeepWhole>{`${formatInt(f.people)} people who shared${words ? ` ${words}` : ""}.`}</KeepWhole>
      </p>{" "}
      {month ? (
        <p className="mt-2 text-base">
          {`Of ${formatInt(month.of)} followed ${count(month.month, "month")} or more after filing, ${formatInt(month.had)} had noted an update. `}
          {own ? (mine > 0 ? `You've noted ${formatInt(mine)}.` : "You've noted none here.") : mine > 0 ? `This case has ${formatInt(mine)}.` : "None is saved on this case."}
        </p>
      ) : null}{" "}
      {f.perPerson ? (
        <BarRows label="Updates each person noted" className="mt-2" rows={eachRows(mine, f.perPerson, whose)} />
      ) : null}{" "}
      {next.length > 0 ? (
        <>
          <p className="mt-3 text-base font-semibold">What came next after an update</p>{" "}
          <BarRows
            label="The next step after an update"
            className="mt-1"
            rows={next.map((n) => ({
              key: n.step,
              label: STAGE[n.step] ?? n.step,
              sub: nextWords(n) || undefined,
              value: n.n,
              text: count(n.n, "update"),
              tone: n.step === "approved" ? "green" : "blue",
            }))}
          />
        </>
      ) : null}{" "}
      {f.gap || between.length > 0 ? (
        <Fold name="updates-apart" summary="How far apart the updates come">
          {f.gap ? (
            <p className="text-base">
              {`Half of the gaps people noted were ${formatInt(f.gap.p25)} to ${formatInt(f.gap.p75)} days.`}
              {since !== null && since >= 0 ? ` ${own ? "Your" : "This case's"} last one was ${since === 0 ? "today" : `${formatInt(since)} ${since === 1 ? "day" : "days"} ago`}.` : null}
            </p>
          ) : null}{" "}
          {between.length > 0 ? (
            <ul className="text-base">
              {between.map((b) => (
                <li key={b.stage} className="mt-1">
                  {b.words}{" "}
                </li>
              ))}
            </ul>
          ) : null}
        </Fold>
      ) : null}{" "}
      <p className="mt-2 text-sm text-muted-foreground">People post more when they have news, so these lean that way.</p>{" "}
      <IntentLink href={updatesHref(group)} className="link inline-flex min-h-11 items-center text-base font-semibold">
        See all of their updates
      </IntentLink>
    </section>
  );
}
