/**
 * USCIS's counts of one form by whole fiscal year, for the form or for one office: received beside approved and denied,
 * what was still waiting at each year's end, and the share of decisions denied. A year with a quarter missing or a cell
 * withheld is an empty dashed column, never a smaller one.
 */

import { FinePrint } from "@/components/data/FinePrint";
import { KeepWhole } from "@/components/ui/keep-whole";
import { PhonePart } from "@/components/ui/phone-part";
import type { ShutOn } from "@/components/ui/phone-fold";
import { UscisQuarterlySource } from "@/components/uscis/UscisQuarterlySource";
import { YearsCharts } from "@/components/uscis/YearsCharts";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { COUNT_CHANGED, decisionsOnly, missingWords, notSplit, wholeYears, yearCount, yearName, yearsAnswer, yearsSentence, type CaseYears } from "@/lib/uscisYears";

export const YEARS_ID = "by-year";

export function YearsOfCases({
  id = YEARS_ID,
  years,
  title,
  line,
  forms,
  subject,
  where,
  rowsHref,
  form,
  row = false,
  shutOn,
}: {
  /** A page with two of these names them apart. */
  id?: string;
  years: CaseYears;
  /** The heading, asked the way people search it. */
  title: string;
  /** The closed handle's line on a phone. */
  line?: string;
  /** The applications in the plural: "N-400s". */
  forms: string;
  /** Who did the approving, as the sentence says it: "this office" or "USCIS". */
  subject: string;
  /** "at this office" or "at USCIS", for the charts' names. */
  where: string;
  /** The same quarters in the search, to filter and download. */
  rowsHref: string;
  /** It follows another closed part on a phone. */
  row?: boolean;
  /** Where it starts shut: on a phone unless said. */
  shutOn?: ShutOn;
  /** The form, where USCIS once counted it another way. */
  form?: string;
}) {
  const rows = years.years;
  const recounted = COUNT_CHANGED[form ?? ""];
  const last = wholeYears(years).at(-1);
  if (!last) return null;
  const sentence = yearsSentence(years, forms, subject);
  // The page's question and answer, word for word as its structured data says them.
  const answer = yearsAnswer(years, forms, subject)?.a;
  const gaps = rows.filter((y) => y.missing.length > 0);
  const { running } = years;
  // The first year counted the new way, where the years before it are counted another.
  const changed = decisionsOnly(years) && rows.some((y) => y.approved !== null) ? rows.find(notSplit) : undefined;
  return (
    <PhonePart row={row} title={title} line={line} shutOn={shutOn}>
      <section id={id} className={shutOn === "both" ? "mt-4 scroll-mt-24" : "mt-12 scroll-mt-24 max-sm:mt-4"} aria-labelledby={`${id}-h`}>
        <h2 id={`${id}-h`} className={shutOn === "both" ? "sr-only" : SECTION_TITLE}>
          <KeepWhole>{title}</KeepWhole>
        </h2>{" "}
        {answer ? (
          <p className="mt-2 max-w-3xl text-base leading-relaxed">
            <KeepWhole>{answer}</KeepWhole>
          </p>
        ) : null}{" "}
        {sentence ? (
          <p className="mt-2 max-w-3xl text-base leading-relaxed">
            <KeepWhole>{sentence}</KeepWhole>
          </p>
        ) : null}{" "}
        <p className="mt-2 max-w-3xl text-base leading-relaxed text-muted-foreground">
          Fiscal years run from October to September. Tap a column for its figures.
        </p>{" "}
        {changed ? (
          <p className="mt-2 max-w-3xl text-base leading-relaxed text-muted-foreground">
            <KeepWhole>{`USCIS stopped giving approvals and denials for ${forms}, and its counts from ${yearName(changed)} on are much higher than before, so the years before aren't comparable.`}</KeepWhole>
          </p>
        ) : null}{" "}
        {recounted ? (
          <p className="mt-2 max-w-3xl text-base leading-relaxed text-muted-foreground">
            <KeepWhole>{`${recounted.why}.`}</KeepWhole>
          </p>
        ) : null}{" "}
        <YearsCharts rows={rows} forms={forms} where={where} narrowWhy={recounted?.denials ? "USCIS counted denials another way" : undefined} />{" "}
        {running ? (
          <p className="mt-4 max-w-3xl text-base leading-relaxed">
            <KeepWhole>
              {`FY${running.fy} so far (${running.quarters} of 4 quarters): ${yearCount(running.received)} received, ${notSplit(running) ? `${yearCount(running.completed)} decided` : `${yearCount(running.approved)} approved, ${yearCount(running.denied)} denied`}.`}
            </KeepWhole>
          </p>
        ) : null}{" "}
        <p className="mt-3">
          <a href={rowsHref} className="link text-base">
            <KeepWhole>{`Every quarter's counts of ${forms}, to filter and download`}</KeepWhole>
          </a>
        </p>{" "}
        <FinePrint summary="How these years are added up, and their source" className="mt-3">
          <p>
            <KeepWhole>
              {`Each year adds its four quarters of USCIS's counts, and waiting is the count on September 30. A year with a quarter USCIS's files don't hold, or a count it withholds (it prints D for one to nine cases), is left as an empty frame.${
                gaps.length ? ` Not counted: ${gaps.map((y) => `${yearName(y)} (${missingWords(y)})`).join("; ")}.` : ""
              }${years.leftOut ? " Where USCIS withheld a count on a line too small to change a year, the line is left out of that year's sum." : ""}`}
            </KeepWhole>
          </p>{" "}
          <p>
            Source: <UscisQuarterlySource asOf={years.asOf} />.
          </p>
        </FinePrint>
      </section>
    </PhonePart>
  );
}
