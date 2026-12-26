import type { ReactNode } from "react";

import { TrendChip, type FigureTrend } from "@/components/data/FigureRow";
import { PhonePart } from "@/components/ui/phone-part";
import { UscisFigureChart, type UscisFigureChartProps } from "@/components/uscis/UscisFigureChart";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { SectionFold } from "@/components/ui/section-fold";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { longDate } from "@convex/lib/months";
import { SECTION_TITLE } from "@/lib/pageTitle";

/** One question a USCIS quarterly figure report answers: the answer in a sentence, the chart, then the source. */
export function UscisFigurePart({
  id,
  title,
  answer,
  trend,
  chart,
  tablePages,
  foldOnWide = false,
  source,
  foldOnPhone,
  children,
}: {
  id: string;
  title: string;
  /** The answer with its number and date. */
  answer: string;
  /** Which way the answer moved, said in its colour under it. */
  trend?: FigureTrend;
  chart: UscisFigureChartProps;
  /** Pages the chart's table on a phone. */
  tablePages?: UscisFigureChartProps["tablePages"];
  /** Shut under its answer at every width: for a question that sits below a page's own answer. */
  foldOnWide?: boolean;
  source: { label: string; href: string; quarterEnd: string };
  /** On a phone the part waits behind its title, with the answer as the line under it. */
  foldOnPhone?: boolean;
  /** Anything more to say under the chart. */
  children?: ReactNode;
}) {
  if (chart.points.length === 0) return null;
  const body = (
    <>
      {trend ? <TrendChip trend={trend} className="mt-3" /> : null}{" "}
      {/* The chart reads the time picked from the address, which a page built ahead of time can't know. */}
      <SearchParamsBoundary>
        <UscisFigureChart {...chart} tablePages={tablePages} />
      </SearchParamsBoundary>{" "}
      {children}{" "}
      <p className="mt-3 text-sm text-muted-foreground">
        <a href={source.href} target="_blank" rel="noopener noreferrer" className="link inline-flex min-h-11 items-center">
          <KeepWhole>{`${source.label}, through ${longDate(source.quarterEnd) ?? source.quarterEnd}`}</KeepWhole>
        </a>
      </p>
    </>
  );
  const part = (
    <section id={id} className="mt-12 scroll-mt-24" aria-labelledby={`${id}-title`}>
      {foldOnWide ? (
        <SectionFold headingId={`${id}-title`} headingClass="" foldOnWide title={keepWhole(title)} line={answer}>
          {body}
        </SectionFold>
      ) : (
        <>
          <h2 id={`${id}-title`} className={SECTION_TITLE}>
            {keepWhole(title)}
          </h2>{" "}
          <p className="mt-2 max-w-3xl text-base leading-relaxed">
            <KeepWhole>{answer}</KeepWhole>
          </p>{" "}
          {body}
        </>
      )}
    </section>
  );
  if (!foldOnPhone || foldOnWide) return part;
  return (
    <PhonePart title={title} line={answer} className="mt-10 sm:mt-0">
      {/* The closed title and its line stay when open, so the section's own are for a screen reader and a computer. */}
      <div className="max-sm:[&>section]:mt-4 max-sm:[&>section>h2]:sr-only max-sm:[&>section>h2+p]:hidden">{part}</div>
    </PhonePart>
  );
}
