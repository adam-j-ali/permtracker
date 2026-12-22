import { approvedShareOfDecisions } from "@convex/lib/approval";
import { FiscalYearsPick } from "@/components/groups/FiscalYearsPick";
import { GroupMonthsPick } from "@/components/groups/GroupMonthsPick";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import type { ReactNode } from "react";
import Link from "next/link";

import { Box, codedWhereRepeated, Ranked, RANKED_LINK } from "@/components/groups/Ranked";
import { WhoByYear } from "@/components/groups/WhoByYear";
import { packGroupYears } from "@/lib/groupYears";
import { Chapter } from "@/components/entities/Chapter";
import { ChapterFold } from "@/components/entities/ChapterFold";
import { yearTrend, type StatCard } from "@/components/entities/EntityPageParts";
import { YearBars, type YearCount } from "@/components/entities/YearBars";
import { GROUP_FLOOR } from "@/lib/groupFloor";
import { GROUP_PATH, type GroupDetail, type GroupKind, type GroupSummary } from "@/lib/db/groups";
import { stateName } from "@/lib/usStateNames";
import { formatInt } from "@/lib/format";
import { entityHref } from "@/lib/entityPayload";
import { keepWhole } from "@/components/ui/keep-whole";

/**
 * One city's, industry's or country's PERM record, in the order a reader needs it: who files here and for what
 * (open, each list in a box), the decisions by year, then the rest of the record behind one line. The headline
 * figures and the answer line sit in the page's header (GroupPages.tsx). Every list is a way into another page, and
 * a link to another group is drawn only when that group is big enough to have a page (the builder's floor), so no
 * link here 404s.
 */

const FLOOR = GROUP_FLOOR;

export const KIND_NOUN: Record<GroupKind, string> = {
  city: "city",
  industry: "industry",
  country: "country of citizenship",
};

/** "FY2016 to FY2025", or the one year. */
export function fySpan(from: number | null, to: number | null): string | null {
  if (from == null || to == null) return null;
  return from === to ? `FY${from}` : `FY${from} to FY${to}`;
}

/**
 * The header's three figures: how many decisions, how they were decided (the certified and denied counts are its
 * note), and what the certified jobs paid. The span of years is the decisions' note, and the decisions carry their
 * year-on-year move, the newest year left out while DOL's file for it is partial.
 */
export function groupFigures(group: GroupSummary, years: readonly YearCount[], partialFy: number | null): StatCard[] {
  const decided = group.certified + group.denied;
  const share = approvedShareOfDecisions(group.certified, group.denied);
  const tally = `${formatInt(group.certified)} certified, ${formatInt(group.denied)} denied`;
  return [
    {
      k: "Decisions",
      v: formatInt(group.total),
      sub: fySpan(group.fyFrom, group.fyTo) ?? "",
      icon: "filings",
      trend: yearTrend(years, partialFy),
    },
    decided >= FLOOR && share !== null
      ? { k: "Approval", v: `${(share * 100).toFixed(1)}%`, sub: tally, icon: "approval" }
      : { k: "Approval", v: "Not shown", sub: `${tally}: too few to rate`, icon: "approval" },
    {
      k: "Median certified wage",
      v: group.medianWage == null ? "n/a" : `$${formatInt(Math.round(group.medianWage))}`,
      sub: group.medianWage == null ? "no wage on the decided cases" : "as filed, every year pooled",
      icon: "wage",
    },
  ];
}

const ANSWER_SUBJECT: Record<GroupKind, (label: string) => string> = {
  city: (l) => `name ${l} as the worksite`,
  industry: () => "carry this industry's code",
  country: (l) => `were for citizens of ${l}`,
};

/** The one line under the name: how many decisions, over which years, and who filed the most. */
export function groupAnswer(kind: GroupKind, group: GroupSummary & { detail: GroupDetail }): string {
  const years = fySpan(group.fyFrom, group.fyTo);
  const when = years ? (group.fyFrom === group.fyTo ? ` in ${years}` : ` from ${years}`) : "";
  const noun = group.total === 1 ? "decision" : "decisions";
  const lead = `${formatInt(group.total)} PERM ${noun}${when} ${ANSWER_SUBJECT[kind](group.label)}.`;
  const top = group.detail.employers[0];
  return top ? `${lead} ${top.name} filed the most.` : lead;
}

export function GroupView({
  kind,
  group,
  yearsOverride,
}: {
  kind: GroupKind;
  group: GroupSummary & { detail: GroupDetail };
  /** A country's FY2008 onward series from perm_country_years. */
  yearsOverride?: YearCount[];
}) {
  const d = group.detail;
  const years = yearsOverride && yearsOverride.length > 0 ? yearsOverride : d.years;
  // Who files here and for what: the two lists most readers came for, open side by side.
  const lead: ReactNode[] = [];
  // Where the work is and who does it: the rest of the record, behind one line.
  const more: ReactNode[] = [];
  const moreNames: string[] = [];

  if (d.employers.length > 0) {
    lead.push(
      <Box key="emp" title="Top sponsors">
        <Ranked label="Top sponsors"
          items={d.employers.map((e) => ({
            key: e.slug ?? `name:${e.name}`,
            n: e.n,
            label: e.slug ? (
              <Link href={entityHref("employer", e.slug)} className={RANKED_LINK}>
                {e.name}
              </Link>
            ) : (
              e.name
            ),
          }))}
        />
      </Box>,
    );
  }
  if (d.occupations.length > 0) {
    const occName = codedWhereRepeated(d.occupations, (o) => o.title, (o) => o.code, "SOC");
    lead.push(
      <Box key="occ" title="Top occupations">
        <Ranked label="Top occupations"
          items={d.occupations.map((o) => ({
            key: o.code,
            n: o.n,
            label: o.slug ? (
              <Link href={entityHref("occupation", o.slug)} className={RANKED_LINK}>
                {occName(o)}
              </Link>
            ) : (
              occName(o)
            ),
          }))}
        />
      </Box>,
    );
  }
  if (kind !== "city" && d.states.length > 0) {
    moreNames.push("states");
    more.push(
      <Box key="st" title="Worksite states">
        <Ranked label="Worksite states" items={d.states.map((s) => ({ key: s.key, n: s.n, label: stateName(s.key) }))} />
      </Box>,
    );
  }
  if (d.cities.length > 0) {
    moreNames.push("cities");
    more.push(
      <Box key="city" title="Worksite cities">
        <Ranked label="Worksite cities"
          items={d.cities.map((c) => ({
            key: c.key,
            n: c.n,
            label:
              c.n >= FLOOR ? (
                <Link href={`${GROUP_PATH.city}/${c.slug}`} className={RANKED_LINK}>
                  {keepWhole(c.label)}
                </Link>
              ) : (
                c.label
              ),
          }))}
        />
      </Box>,
    );
  }
  if (d.industries.length > 0) {
    moreNames.push("industries");
    const named = codedWhereRepeated(d.industries, (i) => i.title, (i) => i.code, "NAICS");
    more.push(
      <Box key="ind" title="Industries">
        <Ranked label="Industries"
          items={d.industries.map((i) => ({
            key: i.code,
            n: i.n,
            label:
              i.n >= FLOOR && i.code.length === 6 ? (
                <Link href={`${GROUP_PATH.industry}/${i.code}`} className={RANKED_LINK}>
                  {named(i)}
                </Link>
              ) : (
                named(i)
              ),
          }))}
        />
      </Box>,
    );
  }
  if (d.countries.length > 0) {
    moreNames.push("countries of citizenship");
    more.push(
      <Box key="cty" title="Countries of citizenship">
        <Ranked label="Countries of citizenship"
          items={d.countries.map((c) => ({
            key: c.key,
            n: c.n,
            label:
              c.n >= FLOOR ? (
                <Link href={`${GROUP_PATH.country}/${c.slug}`} className={RANKED_LINK}>
                  {keepWhole(c.label)}
                </Link>
              ) : (
                c.label
              ),
          }))}
        />
      </Box>,
    );
  }
  if (d.education.length > 0) {
    moreNames.push("education");
    more.push(
      <Box key="edu" title="Worker's education">
        <Ranked label="Worker's education" items={d.education.map((e) => ({ key: e.key, n: e.n, label: e.key }))} />
      </Box>,
    );
  }
  if (d.visa.length > 0) {
    moreNames.push("visas");
    more.push(
      <Box key="visa" title="Visa held when filed">
        <Ranked label="Visa held when filed" items={d.visa.map((v) => ({ key: v.key, n: v.n, label: v.key }))} />
      </Box>,
    );
  }

  const last = moreNames[moreNames.length - 1];
  const moreHint = moreNames.length > 1 ? `The ${moreNames.slice(0, -1).join(", ")} and ${last}` : last ? `The ${last}` : undefined;

  return (
    <>
      {lead.length > 0 ? (
        <Chapter id="who" title="Who files here, and for what" dek="The sponsors and the jobs with the most decisions.">
          {d.months ? <p className="mb-4 max-w-3xl text-base">The lists of sponsors, occupations and states go by fiscal year, never by the months picked further down.</p> : null}{" "}
          {d.byYear ? (
            <SearchParamsBoundary>
              <WhoByYear years={packGroupYears(d.byYear)} showStates={kind !== "city"}>
                <div className="grid grid-cols-1 gap-6 [&>*]:min-w-0 md:grid-cols-2">{lead}</div>
              </WhoByYear>
            </SearchParamsBoundary>
          ) : (
            <div className="grid grid-cols-1 gap-6 [&>*]:min-w-0 md:grid-cols-2">{lead}</div>
          )}
        </Chapter>
      ) : null}

      {years.length > 1 ? (
        <Chapter id="years" title="Year by year">
          <YearBars
            years={years}
            note={
              kind === "country"
                ? "Fiscal years run October to September. DOL printed the worker's citizenship on its old form, so the series runs FY2008 to FY2023. The form in use since mid-2023 doesn't carry it."
                : "Fiscal years run October to September. FY2016 to FY2023 come from DOL's closed-year files, and FY2024 on from its current ones. The newest year is partial until DOL publishes its fourth quarter."
            }
          />{" "}
          <SearchParamsBoundary>
            {d.months ? (
              <GroupMonthsPick months={d.months} years={years.map((y) => ({ fy: y.fy, certified: y.certified, denied: y.denied, withdrawn: y.withdrawn }))} />
            ) : (
              <FiscalYearsPick years={years.map((y) => ({ fy: y.fy, certified: y.certified, denied: y.denied, withdrawn: y.withdrawn }))} />
            )}
          </SearchParamsBoundary>
        </Chapter>
      ) : null}

      {more.length > 0 ? (
        <ChapterFold summary="More of the record" hint={moreHint} className="mt-10">
          <div className="grid grid-cols-1 gap-6 [&>*]:min-w-0 md:grid-cols-2">{more}</div>
        </ChapterFold>
      ) : null}
    </>
  );
}
