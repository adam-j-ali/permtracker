"use client";

import type { ReactNode } from "react";

import { BusiestList } from "@/components/groups/BusiestList";
import { ChoiceBox } from "@/components/ui/time-frame";
import { patchAddress, useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import { formatApprovalRate, formatInt } from "@/lib/format";
import type { GroupYearIndex } from "@/lib/groupYears";
import { approvedShareOfDecisions } from "@convex/lib/approval";
import { CARD_TITLE } from "@/lib/pageTitle";

/** The busiest groups in the fiscal year the reader picks. Until a pick, every year's own chart stands. */
export function BusiestByYear({ years, noun, path, children }: { years: GroupYearIndex; noun: string; path: string; children: ReactNode }) {
  const asked = useUrlSearchParams().get("fy") ?? "";
  const held = Object.keys(years).sort().reverse();
  const picked = held.includes(asked) ? asked : "";
  const list = picked ? years[picked]! : [];
  return (
    <>
      <ChoiceBox label="Fiscal year" value={picked} onChange={(fy) => patchAddress({ fy: fy || null })}>
        <option value="">{"Every year "}</option>
        {held.map((fy) => (
          <option key={fy} value={fy}>{`FY${fy} `}</option>
        ))}
      </ChoiceBox>{" "}
      <div className="mt-6">
        {picked === "" ? (
          children
        ) : (
          <div aria-live="polite">
            <h2 className={CARD_TITLE}>{`The ${list.length} busiest in FY${picked}, by decisions`}</h2>{" "}
            <BusiestList
              label={`The ${list.length} busiest ${noun} in FY${picked}, by PERM decisions`}
              path={path}
              query={`?fy=${picked}`}
              items={list.map(([slug, label, certified, denied, withdrawn]) => {
                const share = approvedShareOfDecisions(certified, denied);
                const total = certified + denied + withdrawn;
                return {
                  slug,
                  label,
                  total,
                  tip: [label, `${formatInt(total)} decisions`, share !== null ? `${formatApprovalRate(share)} approved` : null].filter(Boolean).join("\n"),
                };
              })}
            />
          </div>
        )}
      </div>
    </>
  );
}
