"use client";

import Link from "next/link";

import { keepWhole } from "@/components/ui/keep-whole";
import { patchAddress, useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import { FILTERS, keptBy, type AppRow, type FilterKey } from "@/lib/compare/categories";

const COLUMNS: readonly { key: "worksOn" | "cost" | "reads" | "alerts" | "languages" | "account" | "ads"; label: string }[] = [
  { key: "worksOn", label: "Works on" },
  { key: "cost", label: "Cost" },
  { key: "reads", label: "Reads" },
  { key: "alerts", label: "Alerts" },
  { key: "languages", label: "Languages" },
  { key: "account", label: "Account" },
  { key: "ads", label: "Ads" },
];

/**
 * The app comparison: one table, each row a card on a narrow screen with its labels, and picks that are kept in the
 * address so a filtered list can be shared.
 */
export function AppsTable({ rows, ownSlug }: { rows: readonly AppRow[]; ownSlug: string }) {
  const params = useUrlSearchParams();
  const on: FilterKey[] = FILTERS.map((f) => f.key).filter((k) => params.get(k) === "1");
  const shown = keptBy(rows, on);
  const toggle = (k: FilterKey) => patchAddress({ [k]: on.includes(k) ? null : "1" });
  return (
    <div>
      <div role="group" aria-label="Show only" className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            aria-pressed={on.includes(f.key)}
            onClick={() => toggle(f.key)}
            className={`min-h-11 border-2 border-foreground px-4 text-base font-semibold ${on.includes(f.key) ? "bg-primary text-primary-foreground" : "bg-card hover:bg-tint"}`}
          >
            {keepWhole(f.label)}{" "}
          </button>
        ))}
      </div>{" "}
      <p role="status" className="mt-3 text-base text-soft">
        {shown.length === rows.length ? `All ${rows.length}, this site included.` : `${shown.length} of ${rows.length} match.`}
      </p>{" "}
      {shown.length ? (
        <table className="mt-3 block w-full text-left text-base lg:table lg:border-collapse lg:border-2 lg:border-border">
          <thead className="hidden bg-tint lg:table-header-group">
            <tr>
              <th scope="col" className="px-3 py-3 font-heading font-bold">Tracker{" "}</th>
              {COLUMNS.map((c) => (
                <th key={c.key} scope="col" className="px-3 py-3 font-heading font-bold">
                  {c.label}{" "}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="block space-y-4 lg:table-row-group lg:space-y-0">
            {shown.map((r) => (
              <tr key={r.slug} className={`object block p-4 lg:table-row lg:border-t lg:border-border/25 lg:p-0 lg:shadow-none ${r.slug === ownSlug ? "bg-sage" : ""}`}>
                <th scope="row" className="block text-lg font-bold lg:table-cell lg:px-3 lg:py-3 lg:align-top lg:text-base">
                  {r.slug === ownSlug ? (
                    <>
                      {r.name}{" "}
                      <span className="block text-sm font-normal text-soft">this site</span>
                    </>
                  ) : (
                    <Link href={`/compare/${r.slug}`} prefetch={false} className="link inline-flex min-h-11 items-center">
                      {r.name}
                    </Link>
                  )}{" "}
                </th>
                {COLUMNS.map((c) => (
                  <td key={c.key} className="block pt-2 lg:table-cell lg:px-3 lg:py-3 lg:align-top">
                    <span className="block text-sm font-semibold text-soft lg:hidden">{c.label}{" "}</span>
                    {keepWhole(r[c.key])}{" "}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="mt-3 text-base">None of them does all of those. Take one pick off.</p>
      )}
    </div>
  );
}
