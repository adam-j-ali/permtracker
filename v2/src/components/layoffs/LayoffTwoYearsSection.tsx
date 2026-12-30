import Link from "next/link";

import { NewTabLink } from "@/components/ui/new-tab-link";
import { LayoffTwoYearsTable } from "@/components/layoffs/LayoffTwoYearsTable";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { openingArea, summaries, TWO_YEARS_ID, type TwoYearDoc } from "@/lib/layoffTwoYears";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { KeepWhole } from "@/components/ui/keep-whole";

/**
 * "Two years after a layoff: who files": DOL's proposed bar, what these filings
 * show, and what they can't, with the employers in a table.
 */
export function LayoffTwoYearsSection({ doc }: { doc: TwoYearDoc }) {
  const opening = openingArea(doc);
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
      <p className="mt-3 max-w-3xl text-base leading-relaxed text-muted-foreground">
        This counts decided PERM applications whose employer had filed a WARN notice in the same area in the two years
        before filing. A notice rarely lists job titles, layoffs too small for WARN file none, and the proposed bar is by
        job, so nobody can say from these filings how many applications it would stop. Temporary layoffs are left out.{" "}
        <KeepWhole>{"New York's April to December 2025 notices are in no list or download it offers, so they aren't counted."}</KeepWhole>
      </p>{" "}
      <SearchParamsBoundary>
        <LayoffTwoYearsTable areas={summaries(doc)} openingKey={opening.key} openingRows={opening.rows} since={doc.from} through={doc.through} />
      </SearchParamsBoundary>
    </section>
  );
}
