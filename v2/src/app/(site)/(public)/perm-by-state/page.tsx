/**
 * PERM filings by state: the map page.
 *
 * Real Census geometry filled from the live DOL disclosure aggregates —
 * filings, approval rate, denial rate, median days and median wage per
 * worksite state. Free, on the open data, with the methodology one tab away.
 *
 * The map and the table share one metric selector and one population floor.
 * A choropleth shaded by a rate over seventeen decided cases is a picture of
 * a sample size, so the floor decides how thin a state is allowed to be
 * before its rate stops being coloured — and it never touches a count, which
 * needs no floor.
 */

import { GuidesFor } from "@/components/content/GuidesFor";
import type { Metadata } from "next";
import { PhonePart } from "@/components/ui/phone-part";
import { StageClosingBox } from "@/components/tools/StageNextStep";
import { withSocialCard } from "@/lib/socialCard";
import Link from "next/link";

import { datasetSchemaFor } from "@/lib/datasetSchema";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { openGraphBase } from "@/lib/openGraphBase";
import { StateExplorer, StatePeriodExplorer, UsualPeriodNote, type StateStat } from "@/components/tools/USStateMap";
import { StateConcentration, StateLeaders } from "@/components/tools/StateProfiles";
import { getDisclosureStats } from "@/lib/db/publicData";
import { getStateMonths, getStateProfiles } from "@/lib/db/states";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { softFail } from "@/lib/softRead";
import { packStateMonths } from "@/lib/stateMonths";

import { DataProvenance } from "@/components/data/DataProvenance";
import { FinePrint } from "@/components/data/FinePrint";
import { PageBasics } from "@/components/data/PageBasics";
import { stateName } from "@/lib/usStateNames";
import { formatInt } from "@/lib/format";
import { SITE_URL } from "@/lib/constants/site";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { formatShareOf } from "@convex/lib/format";
import { GuideNext } from "@/components/content/GuideNext";
import { PagePicture } from "@/components/ui/page-picture";
import { AnswerShare } from "@/components/updates/AnswerShare";
import { GuidesFor } from "@/components/content/GuidesFor";

/** The page's datasets, for its source line and its Dataset node alike. */
const DATASETS = ["perm-cases"] as const;
const TITLE = "PERM Filings by State";
const DESCRIPTION =
  "Interactive map of PERM filings by worksite state: volume, approval rate, median days and median wage, from DOL's own disclosure files.";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/perm-by-state" },
  openGraph: {
    ...openGraphBase,
    title: `${TITLE} | PERM Tracker`,
    description: DESCRIPTION,
    url: "/perm-by-state",
  },
}, "perm-by-state");

// The disclosure files are quarterly, so an hourly window bought
// nothing and cost a regeneration per page per hour across 21,178
// entity pages. A day bounds staleness far below the data's own
// cadence, and the ingests expire it on demand when its data moves
// (the /api/revalidate-* routes).
// QUARTERLY DATA, WEEKLY WINDOW, AND A TRIGGER. This reads DOL's quarterly
// disclosure files, which change four times a year; a one-day window meant
// ~364 expiries a year to express four real changes, and every expiry a
// visitor walks into is a paid ISR render of an identical page.
// `POST /api/revalidate-disclosure` expires this the moment a file lands, so
// the long window costs no freshness. It stays a WEEK rather than a month so a
// trigger that never fires bounds the staleness instead of stranding the page.
export const revalidate = 604800;

export default async function PermByStatePage() {
  const [stats, profiles, monthsDoc] = await Promise.all([
    getDisclosureStats(),
    getStateProfiles(),
    // Only the month picker reads these; without them the page stands on its usual view.
    getStateMonths().catch(softFail("perm-by-state/getStateMonths", null)),
  ]);
  const months = packStateMonths(monthsDoc);
  const byState: StateStat[] = stats?.byState ?? [];
  const uniqueCases = stats?.uniqueCases ?? 0;

  const ranked = [...byState].sort((a, b) => b.total - a.total);
  const top = ranked[0];
  const smallHalf = ranked.slice(Math.ceil(ranked.length / 2));
  const smallHalfTotal = smallHalf.reduce((sum, s) => sum + s.total, 0);
  const topBeatsSmallHalf = Boolean(top) && (top?.total ?? 0) > smallHalfTotal;

  // The profiles come from a post-ingest build step, so they can legitimately
  // describe an older window than the aggregates beside them. Both documents
  // stamp the disclosure files they were built from; when those disagree the
  // section is withheld rather than presenting one quarter's leaders under
  // another quarter's totals. Withholding is the same discipline the rest of
  // the site applies to an immature cohort.
  const windowKey = (files: string[] | undefined) => [...(files ?? [])].sort().join("|");
  const profilesMatchWindow =
    profiles !== null && windowKey(profiles.sourceFiles) === windowKey(stats?.sourceFiles);
  const stateProfiles = profilesMatchWindow ? profiles.states : [];

  // The single loudest fact on the page, chosen by measurement rather than
  // picked by hand: the state whose filings sit most heavily in one occupation.
  const mostConcentrated = [...stateProfiles]
    .filter((s) => s.topOccupationShare !== null && s.topOccupations[0])
    .sort((a, b) => (b.topOccupationShare ?? 0) - (a.topOccupationShare ?? 0))[0];

  const datasetSchema = datasetSchemaFor(SITE_URL, DATASETS, {
    name: "PERM labor certification filings by state",
    description: DESCRIPTION,
    url: `${SITE_URL}/perm-by-state`,
  });

  const answer =
    top && uniqueCases
      ? `${stateName(top.state) ?? top.state} has the most PERM filings, ${formatInt(top.total)} of the ${formatInt(uniqueCases)} in DOL's published files. Pick a state to see its own.`
      : null;
  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={datasetSchema} />

      <header>
        <PagePicture name="map" />{" "}
        <h1 className={PAGE_TITLE}>
          PERM filings, state by state
        </h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          {answer ?? "Every certified, denied and withdrawn case, at its worksite state. Pick a state to read it."}
        </p>{" "}
        {answer ? <AnswerShare line={answer} path="/perm-by-state" /> : null}
      </header>
      <StageClosingBox stage="employers" source="perm-by-state" className="mt-6 max-w-5xl" />{" "}

      {byState.length > 0 ? (
        <>
          {months ? (
            <SearchParamsBoundary>
              <StatePeriodExplorer states={byState} months={months} />
            </SearchParamsBoundary>
          ) : (
            <StateExplorer states={byState} />
          )}
          {months ? (
            <SearchParamsBoundary>
              <UsualPeriodNote months={months} />
            </SearchParamsBoundary>
          ) : null}

          {/* The three facts the map cannot say at a glance. */}
          <section className="mt-12 grid [&>*]:min-w-0 grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="dark p-6 border-2 shadow-hard-sm border-black bg-[#141414] text-foreground">
              <p className="text-sm text-muted-foreground">
                Cases in this window
              </p>{" "}
              <p className="mt-2 font-heading text-3xl font-bold tabular-nums">
                {formatInt(uniqueCases)}
              </p>{" "}
              <p className="mt-2 text-sm leading-relaxed text-soft">
                De-duplicated by case number across the quarterly files.
              </p>
            </div>
            <div className="bg-tint p-6 border-2 shadow-hard-sm border-border">
              <p className="text-sm text-muted-foreground">
                Busiest state
              </p>{" "}
              <p className="mt-2 font-heading text-3xl font-bold">
                {top ? top.state : "Not yet"}
              </p>{" "}
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                {!top
                  ? "Awaiting the next quarterly ingest."
                  : topBeatsSmallHalf
                    ? `${formatInt(top.total)} filings, more than the ${smallHalf.length} smallest states put together.`
                    : `${formatInt(top.total)} filings, ${formatShareOf(top.total, uniqueCases || top.total)} of the window.`}
              </p>
            </div>
            <div className="bg-tint p-6 border-2 shadow-hard-sm border-border">
              <p className="text-sm text-muted-foreground">
                Why states differ
              </p>{" "}
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                DOL works one national queue, so median days barely move by
                state. Volume and wages move a lot, which is industry mix.{" "}
                <Link href="/methodology" className="link">
                  Methodology
                </Link>
                .
              </p>
            </div>
          </section>

          {stateProfiles.length > 0 ? (
            <>
              <PhonePart shutOn="both" title="What each state files" line={mostConcentrated?.topOccupations[0] ? `One occupation makes up ${mostConcentrated.topOccupationShare}% of the filings in ${stateName(mostConcentrated.state)}.` : "Each state’s filings by occupation, shaded by volume."} className="mt-10">
                <div className="[&>section]:mt-4 [&>section>h2]:sr-only">
                <section className="mt-12">
                  <h2 className={SECTION_TITLE}>
                    What each state files
                  </h2>{" "}
                  <p className="mt-2 max-w-3xl text-base leading-relaxed text-muted-foreground">
                    Shaded by volume, PERM looks like one national software
                    program. It isn&apos;t.
                    {mostConcentrated && mostConcentrated.topOccupations[0] ? (
                      <>
                        {" "}
                        {stateName(mostConcentrated.state)} is the extreme:{" "}
                        <strong>
                          {mostConcentrated.topOccupationShare}% of its{" "}
                          {formatInt(mostConcentrated.total)} filings are{" "}
                          {mostConcentrated.topOccupations[0].label.toLowerCase()}
                        </strong>
                        .
                      </>
                    ) : null}
                  </p>
                  <StateConcentration states={stateProfiles} className="mt-6" />
                </section>
                </div>
              </PhonePart>

              <PhonePart row shutOn="both" title="Every state’s biggest occupation and biggest employer" line={`The two side by side, for ${stateProfiles.length} states and territories.`}>
                <div className="[&>section]:mt-4 [&>section>h2]:sr-only">
                <section className="mt-12">
                  <h2 className={SECTION_TITLE}>
                    Every state&apos;s biggest occupation and biggest employer
                  </h2>{" "}
                  {/* How the names were grouped, and the worked example that
                      shows it working: method, not a correction to any figure. */}
                  <FinePrint summary="How employers are grouped" className="mt-2">
                    <p>
                      DOL prints the same firm under several spellings, so these
                      are grouped by the company behind each name. Washington&apos;s leader is one company written
                      two ways, which ranked as two until they were merged.
                    </p>
                  </FinePrint>{" "}
                  <StateLeaders states={stateProfiles} className="mt-6" />
                </section>
                </div>
              </PhonePart>
            </>
          ) : null}

          <section className="mt-10 border-2 shadow-hard-sm p-6 border-border">
            <h2 className="font-heading text-lg font-bold">
              Reading a rate off a small state
            </h2>{" "}
            <p className="mt-2 max-w-3xl text-base leading-relaxed text-muted-foreground">
              The smallest jurisdictions decide a couple of dozen cases, where
              one denial swings a rate by several points, so they stay
              uncoloured on rates and medians. Ranked denial rates with a 95%
              range are on the{" "}
              <Link href="/perm-denial-risk" className="link">
                denial rates page
              </Link>
              .
            </p>
            {/* The floor's mechanics, not a correction to a number: the
                sentence above is what changes how a rate should be read. */}
            <FinePrint summary="Turning the floor off" className="mt-2">
              <p>
                Drop it to nothing and the small states come back, with the same
                denominator beside them in the table.
              </p>
            </FinePrint>
          </section>
        </>
      ) : (
        <section className="mt-10 bg-tint p-8 text-center border-2 shadow-hard border-border">
          <p className="text-lg text-muted-foreground">
            The state aggregates land with the quarterly disclosure ingest.
            Until then, the{" "}
            <Link href="/perm-queue#wait" className="link">
              processing times page
            </Link>{" "}
            carries the live queue.
          </p>
        </section>
      )}

      {/* Both doors, as everywhere on the data surface. */}
      <section className="mt-12 grid [&>*]:min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
        <div >
          <h2 className="font-heading text-lg font-bold">Waiting on a case here?</h2>{" "}
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Your state doesn’t change your place in line. The filing month
            does. The{" "}
            <Link href="/tools/perm-timeline-calculator" className="link">
              decision estimator
            </Link>{" "}
            reads your month against the live queue.
          </p>
        </div>
        <div >
          <h2 className="font-heading text-lg font-bold">Filing them?</h2>{" "}
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Benchmark a case against the national medians, then track its
            deadlines.{" "}
            <Link href="/signup" className="link">
              Free account
            </Link>
            .
          </p>
        </div>
      </section>
      <PageBasics page="perm-by-state" />{" "}
      <p className="mt-8 max-w-3xl text-sm leading-relaxed text-muted-foreground">
        Filings newer than DOL&apos;s last published file aren&apos;t in these figures: DOL reports the worksite state only when it publishes the decided case. Those are on the <Link href="/perm-cases#live" className="link">live list</Link>, by employer.
      </p>{" "}
      <GuideNext slug="reading-the-perm-data">{"How to read the PERM data"}</GuideNext>{" "}
      <GuidesFor page="/perm-by-state" />{" "}
      <GuidesFor page="/perm-by-state" />{" "}
      <DataProvenance datasets={DATASETS} />
    </div>
  );
}
