import Link from "next/link";

import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { ListPages } from "@/components/ui/list-pages";
import { ScrollBox } from "@/components/ui/scroll-box";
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
  const bodyId = `posted-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  return (
    <>
    <ScrollBox className="mt-4 max-w-3xl" label={label}>
      <table className="w-full text-left text-base">
        <thead>
          <tr>
            <th scope="col" className="py-2 pr-2 font-semibold sm:pr-4">
              Form{" "}
            </th>
            <th scope="col" className="py-2 pr-2 font-semibold sm:pr-4">
              What it is{" "}
            </th>
            <th scope="col" className="whitespace-nowrap py-2 font-semibold">
              Posted time{" "}
            </th>
          </tr>
        </thead>
        <tbody id={bodyId}>
          {rows.map((r) => (
            <tr key={`${r.form}-${r.subtype}`} className="border-t-2 border-border">
              <td className="whitespace-nowrap py-2 pr-2 font-mono sm:pr-4">
                {formPage(r.form.toLowerCase()) ? (
                  <Link href={`/uscis-processing-times/${r.form.toLowerCase()}`} className="link whitespace-nowrap inline-flex min-h-11 items-center sm:min-h-0">
                    {r.form}
                  </Link>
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
        </tbody>
      </table>
    </ScrollBox>{" "}
      <ListPages listId={bodyId} total={rows.length} perPage={rows.length} phonePerPage={10} paramKey="posted" noun="forms and categories" />
    </>
  );
}
