"use client";

import { IntentLink } from "@/components/ui/intent-link";
import type { ReactNode } from "react";

import { keepWhole } from "@/components/ui/keep-whole";
import { Box, codedWhereRepeated, Ranked, RANKED_LINK } from "@/components/groups/Ranked";
import { ChoiceBox } from "@/components/ui/time-frame";
import { patchAddress, useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import { entityHref } from "@/lib/entityPayload";
import { pairsOf, type PackedGroupYears } from "@/lib/groupYears";
import { stateName } from "@/lib/usStateNames";

/** Who files here and for what, in the fiscal year the reader picks. Until a pick, the page's own lists stand. */
export function WhoByYear({ years, showStates, children }: { years: PackedGroupYears; showStates: boolean; children: ReactNode }) {
  const asked = useUrlSearchParams().get("fy") ?? "";
  const held = Object.keys(years.years).sort().reverse();
  if (held.length < 2) return <>{children}</>;
  const picked = held.includes(asked) ? asked : "";
  const [employers, occupations, states] = picked ? years.years[picked]! : [[], [], []];
  const jobs = pairsOf(occupations).map(([i, n]) => {
    const [title, slug, code] = years.occupations[i]!;
    return { title, slug, code, n };
  });
  const jobName = codedWhereRepeated(jobs, (o) => o.title, (o) => o.code, "SOC");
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
          <div className="grid grid-cols-1 gap-6 [&>*]:min-w-0 md:grid-cols-2" aria-live="polite">
            <Box title={`Top sponsors, FY${picked}`}>
              <Ranked
                label={`Top sponsors in FY${picked}`}
                items={pairsOf(employers).map(([i, n]) => {
                  const [name, slug] = years.employers[i]!;
                  return {
                    key: slug ?? `name:${name}`,
                    n,
                    label: slug ? (
                      <IntentLink href={entityHref("employer", slug)} className={RANKED_LINK}>
                        {name}
                      </IntentLink>
                    ) : (
                      name
                    ),
                  };
                })}
              />
            </Box>{" "}
            <Box title={`Top occupations, FY${picked}`}>
              <Ranked
                label={`Top occupations in FY${picked}`}
                items={jobs.map((o) => ({
                  key: o.code,
                  n: o.n,
                  label: o.slug ? (
                    <IntentLink href={entityHref("occupation", o.slug)} className={RANKED_LINK}>
                      {keepWhole(jobName(o))}
                    </IntentLink>
                  ) : (
                    jobName(o)
                  ),
                }))}
              />
            </Box>{" "}
            {showStates ? (
              <Box title={`Worksite states, FY${picked}`}>
                <Ranked
                  label={`Worksite states in FY${picked}`}
                  items={pairsOf(states).map(([i, n]) => ({ key: years.states[i]!, n, label: stateName(years.states[i]!) }))}
                />
              </Box>
            ) : null}
          </div>
        )}
      </div>
    </>
  );
}
