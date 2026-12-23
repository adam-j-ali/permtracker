import Link from "next/link";

import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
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
  return (
    <ScrollBox className="mt-4 max-w-3xl" label={label}>
      <table className="w-full text-left text-base">
        <thead>
          <tr>
            <th scope="col" className="py-2 pr-4 font-semibold">
              Form{" "}
            </th>
            <th scope="col" className="py-2 pr-4 font-semibold">
              What it is{" "}
            </th>
            <th scope="col" className="whitespace-nowrap py-2 font-semibold">
              Posted time{" "}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={`${r.form}-${r.subtype}`} className="border-t-2 border-border">
              <td className="whitespace-nowrap py-2 pr-4 font-mono">
                {formPage(r.form.toLowerCase()) ? (
                  <Link href={`/uscis-processing-times/${r.form.toLowerCase()}`} className="link whitespace-nowrap">
                    {r.form}
                  </Link>
                ) : (
                  <KeepWhole>{r.form}</KeepWhole>
                )}{" "}
              </td>
              <td className="py-2 pr-4">{keepWhole(r.label ?? r.subtype)}{" "}</td>
              <td className={cn("py-2 font-mono", r.posted !== null && "whitespace-nowrap")}>
                {r.posted === null ? (r.postedText ?? "No figure posted") : `${r.posted} ${r.posted === 1 ? "month" : "months"}`}{" "}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollBox>
  );
}
