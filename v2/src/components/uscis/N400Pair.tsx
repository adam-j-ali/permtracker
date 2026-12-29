"use client";

/**
 * Two field offices for the same N-400 filing day, on one scale. The address holds the two offices and never the day.
 * Without a day it shows someone who filed in the newest counted month.
 */

import { Fragment, useId, useMemo } from "react";

import ShareButtons from "@/components/content/ShareButtons";
import { RangeBars, type RangeRow } from "@/components/uscis/RangeBars";
import { FilterCombobox } from "@/components/ui/filter-combobox";
import { KeepWhole } from "@/components/ui/keep-whole";
import { Label } from "@/components/ui/label";
import { patchAddress, useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import { FIELD_BOX } from "@/lib/fieldBox";
import { formatInt } from "@/lib/format";
import { estimateN400Line, yearAhead, yearSpeed, type N400Line } from "@/lib/n400Line";
import { countryMonths, officeQuarters, type N400Counts } from "@/lib/n400Offices";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { nearlyAllDecided, pairWords, PAST_REACH, rangeWords, halfRange } from "@/lib/n400Words";
import { FIELD_OFFICES, N400_OFFICES_PATH, officePlace, type UscisOffice } from "@/lib/uscisOffices";
import { monthYear } from "@convex/lib/months";

/** The address's two picks, each an office's page slug. */
const PARAMS = ["office", "with"] as const;
/** Lime for the reader's own office, blue for the other. */
const TONES = ["bg-primary", "bg-chart-blue"] as const;

const month = (m: string) => monthYear(m) ?? m;

const COUNTS: { label: string; of: (line: N400Line) => number | undefined }[] = [
  { label: "Waiting", of: (l) => l.waiting },
  { label: "Filed before you and still waiting", of: (l) => l.ahead },
  { label: "Received a month", of: (l) => yearAhead(l)?.received },
  { label: "Decided a month", of: (l) => yearAhead(l)?.decided },
];

function rowFor(o: UscisOffice, line: N400Line | null, tone: string): RangeRow {
  const range = line && !nearlyAllDecided(line) ? halfRange(line) : null;
  const half = line && range ? (yearSpeed(line)?.half ?? null) : null;
  const value = !line ? "Not worked out" : nearlyAllDecided(line) ? "Nearly all decided" : half ? month(half) : PAST_REACH;
  const note = line && range ? rangeWords(line) : "";
  return { key: o.code, name: officePlace(o), value, from: range?.from ?? null, to: range?.to ?? null, mark: half, note, tip: `${officePlace(o)}\n${value}${note ? `\n${note}` : ""}`, tone };
}

export function N400Pair({ counts, filed }: { counts: N400Counts; filed: string | null }) {
  const ids = [useId(), useId()];
  const params = useUrlSearchParams();
  const country = useMemo(() => countryMonths(counts.country), [counts.country]);
  const offices = FIELD_OFFICES.filter((o) => counts.offices[o.code]);
  const picks = PARAMS.map((p) => offices.find((o) => o.slug === params.get(p)) ?? null);
  const newest = country.at(-1)?.month;
  if (!newest) return null;
  const day = filed ?? `${newest}-15`;
  const filers = filed ? "the people who filed that day" : `the people who filed in ${month(newest)}`;
  const [a, b] = picks;
  const sides = a && b ? [a, b].map((o) => ({ office: o, place: officePlace(o), line: estimateN400Line(officeQuarters(counts, o.code), country, day) })) : null;
  const counted = sides?.find((s) => s.line)?.line?.countedTo ?? newest;
  const address = a && b ? `${N400_OFFICES_PATH}?${PARAMS[0]}=${a.slug}&${PARAMS[1]}=${b.slug}#two-offices` : "";

  return (
    <section id="two-offices" className="mt-12 scroll-mt-24" aria-labelledby="two-offices-h">
      <h2 id="two-offices-h" className={SECTION_TITLE}>
        <KeepWhole>{"Compare two USCIS field offices for an N-400"}</KeepWhole>
      </h2>{" "}
      <p className="mt-2 max-w-3xl text-base leading-relaxed text-muted-foreground">
        <KeepWhole>{`N-400 processing time in Dallas vs Houston, or any two offices, for ${filed ? "your filing day" : `someone who filed in ${month(newest)}; put your own day in above`}.`}</KeepWhole>
      </p>{" "}
      <div className="mt-4 grid max-w-3xl grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
        {PARAMS.map((p, i) => (
          <Fragment key={p}>
            {" "}
            <div>
              <Label htmlFor={ids[i]}>{i === 0 ? "First office" : "Second office"}</Label>{" "}
              <FilterCombobox
                id={ids[i]!}
                noun="field offices"
                options={offices.filter((o) => o.code !== picks[1 - i]?.code).map((o) => ({ value: o.slug, label: officePlace(o), keywords: o.code }))}
                value={picks[i]?.slug ?? ""}
                onChange={(v) => patchAddress({ [p]: v || null })}
                placeholder="Pick an office"
                className={`mt-1.5 w-full ${FIELD_BOX}`}
              />
            </div>
          </Fragment>
        ))}
      </div>{" "}
      {sides ? (
        <div aria-live="polite" className="max-w-3xl">
          <p className="mt-6 font-heading text-xl font-bold sm:text-2xl" data-answer="">
            {pairWords(sides[0]!, sides[1]!, filers)}
          </p>{" "}
          <div className="mt-5">
            <RangeBars
              rows={sides.map((s, i) => rowFor(s.office, s.line, TONES[i]!))}
              start={counted}
              label={`When N-400s filed that day are decided, ${sides[0]!.place} beside ${sides[1]!.place}`}
            />
          </div>{" "}
          <table className="mt-6 w-full border-collapse text-base">
            <caption className="pb-2 text-left font-bold">{`At the end of ${month(counted)}, with monthly figures from the last 12 months`}</caption>
            <thead className="border-b-2 border-foreground">
              <tr>
                <th scope="col" className="py-2 pr-2 text-left">Count{" "}</th>
                {sides.map((s) => (
                  <th key={s.office.code} scope="col" className="px-1 py-2 text-right">{s.office.name}{" "}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {COUNTS.map((c) => (
                <tr key={c.label} className="border-b border-border">
                  <th scope="row" className="py-2 pr-2 text-left font-normal">{c.label}{" "}</th>
                  {sides.map((s) => {
                    const n = s.line ? c.of(s.line) : undefined;
                    return (
                      <td key={s.office.code} className="px-1 py-2 text-right font-mono tabular-nums">{n === undefined ? "Not given" : formatInt(n)}{" "}</td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>{" "}
          <p className="mt-3 text-base leading-relaxed">
            <KeepWhole>{"USCIS gives your case to the office for the address where you live, so you can't move it to a faster one."}</KeepWhole>
          </p>{" "}
          <div className="mt-5">
            <ShareButtons title={`N-400 at ${sides[0]!.office.name} and ${sides[1]!.office.name}`} url={address} />
          </div>
        </div>
      ) : null}
    </section>
  );
}
