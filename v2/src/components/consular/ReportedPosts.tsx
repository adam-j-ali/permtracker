import { IntentLink } from "@/components/ui/intent-link";
import { PhonePart } from "@/components/ui/phone-part";
import { ChatsCircleIcon } from "@phosphor-icons/react/ssr";

import { BarRows, type BarRow } from "@/components/data/BarRows";
import { FigurePlate } from "@/components/tools/FigurePlate";
import { MIN_REPORTS, SELF_REPORTED } from "@/lib/consularReport";
import type { BusiestPost } from "@/lib/consularReportView";
import { formatInt, formatShareOf } from "@/lib/format";
import type { PostReportMonths } from "@/lib/consularReportView";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";

import { ReportedMonthsPick } from "./ReportedMonthsPick";

/**
 * The index page's small panel: the consulates with the most reports from visitors in the last 30 days, and
 * the share of their interview results that were a 221(g). The hourly build (scripts/lib_reported_summary.py)
 * already leaves out a post under three reports and a share under three results; this panel also drops a slug
 * State's tables don't list, so a made-up one is never named here.
 */

const SHOWN = 8;

export function ReportedPosts({
  foldOnPhone = false,
  busiest,
  posts,
  postMonths = {},
  today,
  className,
}: {
  busiest: readonly BusiestPost[];
  /** Every consulate State's tables list, slug to name. */
  posts: readonly { slug: string; name: string }[];
  /** Each consulate's months past the floor, for the month pick. */
  postMonths?: PostReportMonths;
  today?: string;
  className?: string;
  /** On a phone the part is shut under its title until asked for. */
  foldOnPhone?: boolean;
}) {
  const names = new Map(posts.map((p) => [p.slug, p.name]));
  const rows: BarRow[] = busiest
    .filter((b) => names.has(b.post))
    .slice(0, SHOWN)
    .map((b) => {
      const name = names.get(b.post)!;
      const share = b.results !== null && b.g221 !== null ? formatShareOf(b.g221, b.results) : null;
      return {
        key: b.post,
        label: (
          <IntentLink href={`/consular-posts/${b.post}#reports`} className="link">
            {name}
          </IntentLink>
        ),
        sub: share ? `${share} of ${formatInt(b.results!)} results ended in 221(g)` : `Too few results yet for a 221(g) share`,
        value: b.reports30,
        text: `${formatInt(b.reports30)} report${b.reports30 === 1 ? "" : "s"}`,
        tone: "primary",
        tip: `${name}\n${formatInt(b.reports30)} reports in the last 30 days\n${share ? `${share} of results ended in 221(g)` : "Too few results yet"}\n${SELF_REPORTED}`,
      };
    });

  const plate = (
    <FigurePlate
      title="What visitors report"
      subject="The last 30 days"
      caption={`The consulates with the most interview reports from visitors to this site, and the share of their results that were a 221(g). A consulate shows once ${MIN_REPORTS} people have reported there. Each one's page has the rest, and a form to add yours.`}
      source={`${SELF_REPORTED}.`}
      className={className}
    >
      {rows.length ? (
        <BarRows inline rows={rows} label="Consulates with the most visitor reports in the last 30 days" />
      ) : (
        <p className="flex items-start gap-2 text-base text-muted-foreground">
          <ChatsCircleIcon aria-hidden="true" weight="bold" className="mt-1 size-4 shrink-0" /> No consulate has{" "}
          {MIN_REPORTS} reports from the last 30 days yet. Each consulate&apos;s page has a form to share an interview.
        </p>
      )}{" "}
      {today && Object.keys(postMonths).some((p) => names.has(p)) ? (
        <SearchParamsBoundary>
          <ReportedMonthsPick months={postMonths} names={Object.fromEntries(names)} today={today} />
        </SearchParamsBoundary>
      ) : null}
    </FigurePlate>
  );
  if (!foldOnPhone) return plate;
  return (
    <PhonePart title="What visitors report" line={rows[0] ? `The most reports: ${names.get(busiest.find((b) => names.has(b.post))!.post)}, ${rows[0].text} in 30 days.` : "No consulate has enough recent reports yet."} className="max-sm:mt-3">
      {/* The closed title names the part, so the chart's own title band is for a screen reader. */}
      <div className="max-sm:[&>figure]:mt-4 max-sm:[&>figure>div:first-of-type]:sr-only">{plate}</div>
    </PhonePart>
  );
}
