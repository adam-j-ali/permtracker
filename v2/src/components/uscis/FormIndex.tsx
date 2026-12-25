import Link from "next/link";
import { Fragment } from "react";

import { BoldPicture } from "@/components/ui/bold-picture";
import { KeepWhole } from "@/components/ui/keep-whole";
import { PhoneFold } from "@/components/ui/phone-fold";
import { FORM_FACES, FORM_GROUPS } from "@/lib/uscisFormFaces";

export interface FormIndexFigure {
  /** "3.3 months", or a count for a form USCIS gives no time for. */
  text: string;
  /** What it is, in three or four words. */
  says: string;
}

/** "I-140, I-485, I-130 and 5 more". */
const inside = (forms: readonly string[]) => (forms.length > 4 ? `${forms.slice(0, 3).join(", ")} and ${forms.length - 3} more` : `${forms.slice(0, -1).join(", ")} and ${forms.at(-1)}`);

/**
 * Every USCIS form as somewhere to go: grouped by what a person is doing, each under the words people use for it, with
 * its wait beside it. A phone shows the eight groups and opens the one that's pressed; a wide screen shows them all.
 */
export function FormIndex({ forms }: { forms: ReadonlyArray<{ form: string; slug: string; figure: FormIndexFigure | null }> }) {
  const byForm = new Map(forms.map((f) => [f.form, f]));
  // A phone sees the eight groups as one framed list; from 640px up each is its own card.
  return (
    <ul className="gap-4 max-sm:divide-y-2 max-sm:divide-border max-sm:border-2 max-sm:border-[var(--object-border)] max-sm:bg-card max-sm:shadow-[var(--object-shadow)] lg:columns-2">
      {FORM_GROUPS.map((g) => (
        <Fragment key={g.name}>
          <li className="break-inside-avoid overflow-clip sm:mb-4 sm:border-2 sm:border-[var(--object-border)] sm:bg-card sm:shadow-[var(--object-shadow)]">
            <PhoneFold
              className="[&>summary]:pr-4"
              title={
                <span className="flex min-w-0 flex-1 items-center gap-4 p-3 sm:p-4">
                  <BoldPicture name={g.picture} framed className="w-20 shrink-0 sm:w-24" />{" "}
                  <span className="min-w-0">
                    <span className="block font-heading text-lg font-bold leading-snug sm:text-xl">
                      <KeepWhole>{g.name}</KeepWhole>
                    </span>{" "}
                    <span className="mt-0.5 block text-base font-normal leading-snug">
                      {/* Folded, the numbers say what's inside; open, they're right below. */}
                      <span className="sm:hidden">
                        <KeepWhole>{inside(g.forms)}</KeepWhole>
                      </span>{" "}
                      <span className="max-sm:hidden">{`${g.forms.length} forms`}</span>
                    </span>
                  </span>
                </span>
              }
            >
              <ul className="divide-y divide-border border-t-2 border-border">
                {g.forms.map((form) => {
                  const f = byForm.get(form);
                  if (!f) return null;
                  return (
                    <Fragment key={form}>
                      <li>
                        <Link
                          href={`/uscis-processing-times/${f.slug}`}
                          prefetch={false}
                          className="flex min-h-14 items-center justify-between gap-3 px-4 py-2.5 hover:bg-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                        >
                          <span className="min-w-0">
                            <span className="block font-semibold leading-snug">
                              <KeepWhole>{FORM_FACES[form]!.called}</KeepWhole>
                            </span>{" "}
                            <span className="block whitespace-nowrap font-mono text-sm">{form}</span>
                          </span>{" "}
                          {f.figure ? (
                            <span className="max-w-[45%] shrink-0 text-right">
                              <span className="block font-bold tabular-nums">{f.figure.text}</span>{" "}
                              <span className="block text-sm text-soft">{f.figure.says}</span>
                            </span>
                          ) : null}
                        </Link>
                      </li>{" "}
                    </Fragment>
                  );
                })}
              </ul>
            </PhoneFold>
          </li>{" "}
        </Fragment>
      ))}
    </ul>
  );
}
