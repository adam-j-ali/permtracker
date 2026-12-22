"use client";

import type { ComponentProps, ReactNode } from "react";

import { RankedRateViews, RateViews } from "@/components/tools/RateBars";
import { ChoiceBox } from "@/components/ui/time-frame";
import { patchAddress, useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import type { DenialYear } from "@/lib/db/publicData";
import { formatInt } from "@/lib/format";
import { deniedShareOfDecisions } from "@convex/lib/approval";
import { longDate } from "@convex/lib/months";

/**
 * The denial cuts for the fiscal year a reader picks (`?fy=`), the pooled window until then. One address for the three
 * cuts, so a pick at any of them moves all three.
 */

export type YearFacts = Pick<DenialYear, "baseline" | "finished" | "through">;

function useYear(years: Record<string, YearFacts>) {
  const asked = useUrlSearchParams().get("fy");
  return asked && years[asked] ? asked : null;
}

function YearBox({ years, picked }: { years: Record<string, YearFacts>; picked: string | null }) {
  const facts = picked ? years[picked] : null;
  return (
    <div className="mb-4">
      <div className="flex">
        <ChoiceBox label="Fiscal year" value={picked ?? "all"} onChange={(fy) => patchAddress({ fy: fy === "all" ? null : fy })}>
          <option value="all">{"Every year together "}</option>
          {Object.keys(years)
            .sort()
            .reverse()
            .map((fy) => (
              <option key={fy} value={fy}>{`FY ${fy}${years[fy]!.finished ? "" : ", unfinished"} `}</option>
            ))}
        </ChoiceBox>
      </div>{" "}
      {facts ? (
        <p className="mt-2 text-sm text-muted-foreground" aria-live="polite">
          {`FY ${picked}: ${facts.baseline.denialRate}% of ${formatInt(facts.baseline.decided)} decided cases were denied.${
            facts.finished ? "" : ` The year is unfinished: DOL's files run through ${longDate(facts.through) ?? facts.through}.`
          }`}
        </p>
      ) : null}
    </div>
  );
}

export function FlagsByYear({
  years,
  byFlag,
  labels,
  pooled,
  children,
}: {
  years: Record<string, YearFacts>;
  byFlag: Record<string, DenialYear["byFlag"]>;
  /** Each factor's name and what the form asks. */
  labels: Record<string, { label: string; what: string }>;
  pooled: ComponentProps<typeof RateViews>;
  /** What's said under the pooled figures only. */
  children?: ReactNode;
}) {
  const picked = useYear(years);
  const rows = picked ? byFlag[picked]! : null;
  const thin = rows ? Object.keys(labels).filter((k) => !rows.some((r) => r.bucket === k)) : [];
  return (
    <>
      <YearBox years={years} picked={picked} />{" "}
      {!rows ? (
        <>
          <RateViews {...pooled} />
          {children}
        </>
      ) : (
        <>
          {rows.length > 0 ? (
            <RateViews
              {...pooled}
              rows={rows.map((r) => ({ label: labels[r.bucket]?.label ?? r.bucket, note: labels[r.bucket]?.what, rate: r.denialRate, decided: r.decided, denied: r.denied }))}
              baseline={years[picked!]!.baseline.denialRate}
            />
          ) : null}{" "}
          {thin.length > 0 ? (
            <p className="mt-3 text-base leading-relaxed text-muted-foreground">
              {`Too few decisions in FY ${picked} for a rate: ${thin.map((k) => labels[k]!.label.toLowerCase()).join(", ")}.`}
            </p>
          ) : null}
        </>
      )}
    </>
  );
}

export function RankedByYear({
  years,
  counts,
  keys,
  ...ranked
}: ComponentProps<typeof RankedRateViews> & {
  years: Record<string, YearFacts>;
  /** [certified, denied] by year, then by the key of each row. */
  counts: Record<string, Record<string, [number, number]>>;
  /** The key of each of `rows`, in the same order. */
  keys: string[];
}) {
  const picked = useYear(years);
  const rows = picked
    ? ranked.rows.flatMap((r, i) => {
        const [certified, denied] = counts[picked]?.[keys[i]!] ?? [0, 0];
        const share = deniedShareOfDecisions(certified, denied);
        return share === null ? [] : [{ ...r, rate: Number((share * 100).toFixed(2)), decided: certified + denied, denied }];
      })
    : ranked.rows;
  return (
    <>
      <YearBox years={years} picked={picked} />{" "}
      <RankedRateViews {...ranked} rows={rows} baseline={picked ? years[picked]!.baseline.denialRate : ranked.baseline} />
    </>
  );
}
