"use client";

import { Fragment } from "react";

import { ChartTips } from "@/components/data/ChartTips";
import { ROW_LINK } from "@/components/entities/caseRows";
import { ChapterFold } from "@/components/entities/ChapterFold";
import { IntentLink } from "@/components/ui/intent-link";
import type { WorkerFacet, WorkerFacetRow } from "@/lib/db/employerHistory";
import { cn } from "@/lib/utils";
import { formatInt } from "@/lib/format";
import { keepWhole } from "@/components/ui/keep-whole";

/**
 * Who an employer (or an occupation) sponsored. The recent years, from DOL's
 * published files since FY2024, show first: countries of citizenship and the
 * visa held at filing. The FY2016 to FY2023 cases, the only ones that also name
 * education, schools and fields of study, wait in a fold under them. Each part
 * names its years rather than implying it describes today's filings.
 *
 * Bars inside each panel, scaled to that panel's own leader: the question is
 * "how concentrated", and a bar answers it before a number does.
 */

type Rows = readonly (Pick<WorkerFacetRow, "label" | "n"> & { key?: string | null })[];
type Facets = Partial<Record<WorkerFacet, Rows>>;

const PANELS: { facet: WorkerFacet; title: string }[] = [
  { facet: "citizenship", title: "Country of citizenship" },
  { facet: "education", title: "Worker's education" },
  { facet: "visa_class", title: "Visa held when filed" },
  { facet: "institution", title: "Schools" },
  { facet: "major", title: "Fields of study" },
];

/** The case search's filter for a figure's value: only these two are on every PERM form, so only they're searchable. */
const SEARCHED_BY: Partial<Record<WorkerFacet, string>> = { citizenship: "country", visa_class: "visa" };

const OLDER_YEARS = "FY2016 to FY2023";

/** `dated` names the years in the heading: the older cases' lists sit under the newer ones of the same names. */
function Panel({ title, rows, years, dated, hrefOf }: { title: string; rows: Rows; years: string; dated: boolean; hrefOf?: (key: string) => string }) {
  const top = rows[0]?.n ?? 0;
  return (
    <section>
      <h4 className="text-base font-bold">{dated ? `${title}, ${years}` : title}</h4>{" "}
      <ChartTips label={`${title}, ${years} cases`} className="mt-3">
      <ul className="space-y-2.5">
        {rows.map((r, i) => (
          <Fragment key={r.label}>
            {" "}
            <li data-tip={`${r.label}\n${formatInt(r.n)} ${r.n === 1 ? "case" : "cases"}, ${years}\n#${i + 1} of the top ${rows.length}`}>
              <span className="flex items-baseline justify-between gap-3">
                {hrefOf && r.key ? (
                  <IntentLink href={hrefOf(r.key)} className={cn(ROW_LINK, "min-w-0 text-sm font-bold")}>
                    <span className="truncate">{keepWhole(r.label)}</span>
                  </IntentLink>
                ) : (
                  <span className="min-w-0 truncate text-sm font-bold">{keepWhole(r.label)}</span>
                )}{" "}
                <span className="shrink-0 font-mono text-sm tabular-nums text-muted-foreground">{formatInt(r.n)}</span>
              </span>{" "}
              <span className="mt-1 block h-2 w-full bg-sage" aria-hidden="true">
                <span
                  className="block h-full bg-primary"
                  style={{ width: `${top > 0 ? Math.max(2, (r.n / top) * 100) : 0}%` }}
                />
              </span>
            </li>
          </Fragment>
        ))}
      </ul>
      </ChartTips>
    </section>
  );
}

const panelsOf = (facets: Facets) => PANELS.filter((p) => (facets[p.facet]?.length ?? 0) > 0);

function Panels({ facets, years, cases, dated = false }: { facets: Facets; years: string; cases?: string; dated?: boolean }) {
  const linkFor = (facet: WorkerFacet) => {
    const filter = SEARCHED_BY[facet];
    return cases && filter ? (key: string) => `${cases}&${new URLSearchParams({ [filter]: key })}` : undefined;
  };
  return (
    <div className="mt-4 grid grid-cols-1 gap-x-8 gap-y-6 [&>*]:min-w-0 md:grid-cols-2 xl:grid-cols-3">
      {panelsOf(facets).map((p) => (
        <Panel key={p.facet} title={p.title} rows={facets[p.facet]!} years={years} dated={dated} hrefOf={linkFor(p.facet)} />
      ))}
    </div>
  );
}

export function WorkerMix({
  facets,
  recent,
  subject,
  className,
}: {
  /** The FY2016 to FY2023 cases. */
  facets: Facets;
  /** The published files since FY2024, and the years they cover ("FY2024 to FY2026"). */
  recent?: { facets: Facets; years: string; /** The search holding those cases (workerCases), so a row opens its own. */ cases?: string } | null;
  /** "they" for an employer, "this occupation" for an occupation. */
  subject: "employer" | "occupation";
  className?: string;
}) {
  const latest = recent && panelsOf(recent.facets).length > 0 ? recent : null;
  const older = panelsOf(facets).length > 0;
  if (!latest && !older) return null;
  const years = latest?.years ?? OLDER_YEARS;
  const note = latest ? "From DOL's published files. Top six of each." : "From DOL's closed-year files. Top six of each.";
  return (
    <section className={cn("mt-10", className)}>
      <h3 className="font-heading text-lg font-bold">
        {subject === "employer" ? `Who they sponsored, ${years}` : `Who filled these jobs, ${years}`}
      </h3>{" "}
      <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{note}</p>{" "}
      <Panels facets={latest?.facets ?? facets} years={years} cases={latest?.cases} />{" "}
      {latest && older ? (
        <ChapterFold summary={`Older cases, ${OLDER_YEARS}`} hint="Citizenship, visa, education, schools and fields of study">
          <Panels facets={facets} years={OLDER_YEARS} dated />
        </ChapterFold>
      ) : null}
    </section>
  );
}
