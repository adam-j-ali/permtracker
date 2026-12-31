"use client";

import { RecordsHere } from "@/components/search/RecordsHere";
import { RequestFailed } from "@/components/tools/RequestFailed";
import { ChoiceBox } from "@/components/ui/time-frame";
import { UpdatesView } from "@/components/updates/UpdatesView";
import { usePublicQuery } from "@/hooks/usePublicQuery";
import { patchAddress, useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import { parseUpdatesAsk, updatesQuery, type UpdateFigures, type UpdatesGroup } from "@/lib/updateFigures";
import { CATEGORY_WORDS, KIND_WORDS, groupFilters, groupWords, officeWords } from "@/lib/updateGroups";

const PICKS = ["kind", "form", "category", "country", "office"] as const;
type Pick = (typeof PICKS)[number];

/** The values that have figures, read off the stored keys ("updates:office-category:SFV:eb2"). */
function offered(keys: readonly string[], office: string | null): Record<Pick, [string, string][]> {
  const parts = keys.map((k) => k.split(":").slice(1));
  const of = (name: string) => parts.filter(([n]) => n === name).map(([, v]) => v!);
  // With an office picked, a category is offered only where that office has its own figures.
  const categories = office ? parts.filter(([n, o]) => n === "office-category" && o === office).map(([, , c]) => c!) : of("category");
  const named = (values: string[], word: (v: string) => string): [string, string][] =>
    values.map((v): [string, string] => [v, word(v)]).sort((a, b) => a[1].localeCompare(b[1]));
  return {
    kind: named(of("code"), KIND_WORDS),
    form: named(of("form"), (v) => v),
    category: named(categories, (v) => CATEGORY_WORDS[v] ?? v),
    country: named(of("country"), (v) => v),
    office: named(of("office"), officeWords),
  };
}

const LABELS: Record<Pick, string> = { kind: "Kind of update", form: "Form", category: "Category", country: "Country", office: "USCIS office" };

/**
 * The pickers over the figures, and the list they're counted from. The page is prerendered with everyone's; a pick
 * fetches that group's and writes the address. One group is counted at a time, so a pick clears the others, except an
 * office and a category, which have figures together.
 */
export function UpdatesPicker({ everyone, keys }: { everyone: UpdateFigures; keys: readonly string[] }) {
  const params = useUrlSearchParams();
  const group: UpdatesGroup = parseUpdatesAsk(params) ?? "all";
  const picked = new URLSearchParams(updatesQuery(group));
  const choices = offered(keys, picked.get("office"));
  const got = usePublicQuery<{ figures: UpdateFigures | null }>(group === "all" ? "skip" : `/api/updates?${updatesQuery(group)}`);
  const figures = group === "all" ? everyone : got.data?.figures;

  const pick = (name: Pick, value: string) => {
    const kept = name === "office" ? ["category"] : name === "category" ? ["office"] : [];
    patchAddress(Object.fromEntries(PICKS.map((p) => [p, p === name ? value || null : value && !kept.includes(p) ? null : picked.get(p)])));
  };

  return (
    <>
      <div role="group" aria-label="Pick whose updates to count" className="mt-6 flex flex-wrap items-end gap-3">
        {PICKS.map((name) =>
          choices[name].length === 0 ? null : (
            <ChoiceBox key={name} label={LABELS[name]} value={picked.get(name) ?? ""} onChange={(v) => pick(name, v)}>
              <option value="">{"Any "}</option>
              {choices[name].map(([value, label]) => (
                <option key={value} value={value}>{`${label} `}</option>
              ))}
            </ChoiceBox>
          ),
        )}
      </div>{" "}
      <div aria-live="polite" className="mt-6">
        {figures ? (
          <UpdatesView figures={figures} full />
        ) : got.failed ? (
          <RequestFailed what="Those figures" failure={got.failure} onRetry={got.retry} />
        ) : got.data ? (
          <p className="text-base">{`Fewer than five people noted an update ${groupWords(group)}.`}</p>
        ) : (
          <p className="min-h-64 text-base text-muted-foreground" role="status">
            {`Counting updates ${groupWords(group)}.`}
          </p>
        )}
      </div>{" "}
      <RecordsHere
        key={updatesQuery(group)}
        set="reported-updates"
        filters={groupFilters(group)}
        label={`Every update people posted${group === "all" ? "" : ` ${groupWords(group)}`}`}
        note="Filter by form, code, day, category, office and more, sort any column or group them."
        placeholder="Search an office, country or code"
        className="mt-12 max-w-4xl"
      />
    </>
  );
}
