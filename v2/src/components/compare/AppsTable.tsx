import Link from "next/link";

import { keepWhole } from "@/components/ui/keep-whole";
import { ScrollBox } from "@/components/ui/scroll-box";
import type { AppRow } from "@/lib/compare/appFilters";

const COLUMNS: readonly { key: "worksOn" | "cost" | "reads" | "alerts" | "languages" | "account" | "ads"; label: string }[] = [
  { key: "worksOn", label: "Works on" },
  { key: "cost", label: "Cost" },
  { key: "reads", label: "Reads" },
  { key: "alerts", label: "Alerts" },
  { key: "languages", label: "Languages" },
  { key: "account", label: "Account" },
  { key: "ads", label: "Ads" },
];

/** Every app and every detail in one real table, for a reader or a machine that wants all of it. On a phone the names stay put while the rest scrolls. */
export function AppsTable({ rows, ownSlug }: { rows: readonly AppRow[]; ownSlug: string }) {
  return (
    <ScrollBox label="Every app, every detail" className="border-2 border-border">
      <table className="w-full min-w-[68rem] border-collapse text-left text-base">
        <thead className="bg-tint">
          <tr>
            <th scope="col" className="sticky left-0 w-36 bg-tint px-3 py-3 font-heading font-bold sm:w-48">App{" "}</th>
            {COLUMNS.map((c) => (
              <th key={c.key} scope="col" className="px-3 py-3 font-heading font-bold">
                {c.label}{" "}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.slug} className="border-t border-border/25">
              <th scope="row" className="sticky left-0 w-36 border-r-2 border-border bg-card px-3 py-2 align-top font-bold sm:w-48">
                {r.slug === ownSlug ? (
                  <span className="inline-flex min-h-11 items-center">{r.name}</span>
                ) : (
                  <Link href={`/compare/${r.slug}`} prefetch={false} className="link inline-flex min-h-11 items-center">
                    {r.name}
                  </Link>
                )}{" "}
              </th>
              {COLUMNS.map((c) => (
                <td key={c.key} className="px-3 py-4 align-top">
                  {keepWhole(r[c.key])}{" "}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollBox>
  );
}
