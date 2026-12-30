import { IntentLink } from "@/components/ui/intent-link";

import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { PagedTable } from "@/components/ui/paged-table";
import { formPage } from "@/lib/uscisForms";
import { cn } from "@/lib/utils";

export interface PostedFormRow {
  form: string;
  subtype: string;
  label: string | null;
  posted: number | null;
  /** USCIS's note where it prints no figure. */
  postedText: string | null;
}

/** USCIS's posted time at one place, a row a form and category; where it prints a note instead, the note. */
export function PostedFormsTable({ rows, label }: { rows: readonly PostedFormRow[]; label: string }) {
  return (
    <PagedTable
      className="mt-4 max-w-3xl"
      label={label}
      tableClassName="w-full text-left text-base"
      perPage={rows.length}
      noun="forms and categories"
      columns={[
        { label: "Form", className: "py-2 pr-2 font-semibold sm:pr-4", keys: rows.map((r) => r.form) },
        { label: "What it is", className: "py-2 pr-2 font-semibold sm:pr-4", keys: rows.map((r) => r.label ?? r.subtype) },
        { label: "Posted time", className: "whitespace-nowrap py-2 font-semibold", keys: rows.map((r) => r.posted), descending: true },
      ]}
      rows={rows.map((r) => (
            <tr key={`${r.form}-${r.subtype}`} className="border-t-2 border-border">
              <td className="whitespace-nowrap py-2 pr-2 font-mono sm:pr-4">
                {formPage(r.form.toLowerCase()) ? (
                  <IntentLink href={`/uscis-processing-times/${r.form.toLowerCase()}`} className="link whitespace-nowrap inline-flex min-h-11 items-center sm:min-h-0">
                    {r.form}
                  </IntentLink>
                ) : (
                  <KeepWhole>{r.form}</KeepWhole>
                )}{" "}
              </td>
              {/* USCIS prints some categories as one long word joined by slashes; a break after each slash keeps the time on a phone. */}
              <td className="py-2 pr-2 sm:pr-4">{keepWhole((r.label ?? r.subtype).replaceAll("/", "/\u200B"))}{" "}</td>
              <td className={cn("py-2 tabular-nums sm:font-mono", r.posted !== null && "whitespace-nowrap")}>
                {r.posted === null ? (r.postedText ?? "No figure posted") : `${r.posted} ${r.posted === 1 ? "month" : "months"}`}{" "}
              </td>
            </tr>
          ))}
    />
  );
}
