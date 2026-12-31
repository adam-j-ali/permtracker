import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";

import { NewTabLink } from "@/components/ui/new-tab-link";
import { LayoffTwoYearsTable } from "@/components/layoffs/LayoffTwoYearsTable";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { BarRows } from "@/components/data/BarRows";
import { formatInt, formatShareOf } from "@/lib/format";
import { areaAddress, busiestStates, openingArea, summaries, TWO_YEARS_ID, type TwoYearDoc } from "@/lib/layoffTwoYears";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { warnStateName } from "@/lib/warnStates";
import { andWords } from "@convex/lib/format";

/** How many of the left out states the note names. */
const NAMED_LEFT_OUT = 4;

/**
 * "Two years after a layoff: who files": DOL's proposed bar, what these filings
 * show, and what they can't, the states side by side, and the employers in a table.
 */
export function LayoffTwoYearsSection({ doc }: { doc: TwoYearDoc }) {
  const opening = openingArea(doc);
  const states = busiestStates(doc);
  const leftOut = doc.uncounted.reduce((n, [, count]) => n + count, 0);
  return (
    <section id={TWO_YEARS_ID} className="mt-10 scroll-mt-14" aria-labelledby="two-years-heading">
      <h2 id="two-years-heading" className={SECTION_TITLE}>
        Two years after a layoff: who files
      </h2>{" "}
      <p className="mt-3 max-w-3xl text-base leading-relaxed">
        DOL has proposed that an employer couldn&apos;t file a PERM application for two years after laying off any U.S.
        worker in the same or a similar job in the same area. It&apos;s a proposed rule (
        <NewTabLink inline href="https://www.federalregister.gov/citation/91-FR-73916">
          91 FR 73916
        </NewTabLink>
        , proposed 20 CFR 656.13(e)(1)), with a comment deadline of January 19, 2027, and it changes nothing unless DOL
        publishes a final rule. <Link href="/blog/proposed-perm-rule-rin-1205-ac29" className="link">What the proposal would change</Link>.
      </p>{" "}
      {states.length > 1 ? (
        <div className="mt-6 max-w-3xl">
          <h3 className="text-lg font-bold">Where it happens most</h3>{" "}
          <BarRows
            inline
            className="mt-3"
            label="Share of each state's PERM applications filed within two years of the employer's layoff notice there"
            rows={states.map((a) => ({
              key: a.key,
              label: (
                <IntentLink href={areaAddress(a.key)} className="link">
                  {warnStateName(a.label)}
                </IntentLink>
              ),
              sub: `${formatInt(a.within)} of ${formatInt(a.applications)} applications`,
              value: a.within / a.applications,
              text: formatShareOf(a.within, a.applications),
              tone: "info",
              href: areaAddress(a.key),
            }))}
          />
        </div>
      ) : null}{" "}
      <p className="mt-5 max-w-3xl text-base leading-relaxed text-muted-foreground">
        This counts decided PERM applications whose employer had filed a WARN notice in the same area in the two years
        before filing. A notice rarely lists job titles, layoffs too small for WARN file none, and the proposed bar is by
        job, so nobody can say from these filings how many applications it would stop. Temporary layoffs are left out.{" "}
        {leftOut > 0
          ? `${formatInt(leftOut)} applications aren't counted, because their state's list of notices doesn't cover the whole two years before them, most of them in ${andWords(doc.uncounted.slice(0, NAMED_LEFT_OUT).map(([s]) => warnStateName(s)))}.`
          : null}
      </p>{" "}
      <SearchParamsBoundary>
        <LayoffTwoYearsTable areas={summaries(doc)} openingKey={opening.key} openingRows={opening.rows} through={doc.through} />
      </SearchParamsBoundary>
    </section>
  );
}
