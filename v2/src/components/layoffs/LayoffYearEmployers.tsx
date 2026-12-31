"use client";

import { IntentLink } from "@/components/ui/intent-link";

import { ChoiceBox } from "@/components/ui/time-frame";
import { keepWhole } from "@/components/ui/keep-whole";
import { patchAddress, useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import { entityHref } from "@/lib/entityPayload";
import { formatInt, formatShareOf } from "@/lib/format";
import type { LayoffDoc } from "@/lib/layoffDisclosures";

/** The busiest employers of an earlier fiscal year the reader picks. The newest year stands until then. */
export function LayoffYearEmployers({ byYear, newest }: { byYear: LayoffDoc["topByYear"]; newest: number }) {
  const years = Object.keys(byYear)
    .filter((y) => Number(y) !== newest && byYear[y]!.length > 0)
    .sort((a, b) => Number(b) - Number(a));
  const asked = useUrlSearchParams().get("fy");
  const fy = asked && years.includes(asked) ? asked : "";
  return (
    <div className="mt-6">
      <ChoiceBox label="An earlier fiscal year" value={fy} onChange={(v) => patchAddress({ fy: v || null })}>
        <option value="">{"Newest year, as above "}</option>
        {years.map((y) => (
          <option key={y} value={y}>{`FY${y} `}</option>
        ))}
      </ChoiceBox>{" "}
      {fy ? (
        <div className="mt-4 border-2 border-border bg-card p-4" aria-live="polite">
          <h3 className="font-heading text-lg font-bold">{`The ${byYear[fy]!.length} with the most, fiscal year ${fy}`}</h3>{" "}
          <ol className="mt-2">
            {byYear[fy]!.map((r) => (
              <li key={r.slug ?? r.name} className="border-b border-border py-1">
                {r.slug ? (
                  <IntentLink href={entityHref("employer", r.slug)} className="link inline-flex min-h-11 items-center">
                    {keepWhole(r.name)}
                  </IntentLink>
                ) : (
                  <span className="inline-block py-2">{keepWhole(r.name)}</span>
                )}{" "}
                <span className="block pb-1 text-sm">{`${formatInt(r.yes)} said yes, ${formatShareOf(r.yes, r.answered)} of its ${formatInt(r.answered)} applications `}</span>
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </div>
  );
}
