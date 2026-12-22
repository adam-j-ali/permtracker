"use client";

import Link from "next/link";

import { maskedReceipt } from "@convex/lib/uscisAccountReads";
import { PasteCasePicker } from "@/components/cases/PasteCasePicker";
import { noStep, type PasteRow, type PasteSave } from "@/components/cases/usePasteSave";
import { RoadNumberForm } from "@/components/dashboard/RoadNumberForm";
import { Button } from "@/components/ui/button";
import { keepWhole } from "@/components/ui/keep-whole";
import { carriedReceipt } from "@/lib/carriedCase";
import type { PastedRead } from "@/lib/uscis/accountReader";

const nameOf = (r: PastedRead): string => `${r.form ?? "A case"}, receipt ${maskedReceipt(r.receipt)}`;

/** What a save came to, in a heading: where everything went, or how many receipts still need a case. */
export function pasteHeading(rows: readonly PasteRow[]): string {
  const left = rows.filter((r) => r.caseId === null && !noStep(r.read)).length;
  if (left > 0) return left === 1 ? "One receipt needs a case" : `${left} receipts need a case`;
  if (rows.some((r) => r.caseId === null)) return "Saved";
  return rows.length === 1 ? "Saved to your case" : `Saved, all ${rows.length} on their cases`;
}

/** Each saved receipt and the case it's on, or what's left to say about it, asked right there. */
export function PasteResults({ save }: { save: PasteSave }) {
  const { rows, busy, waiting, clientOpen, place, placeOnFamily } = save;
  if (!rows) return null;
  return (
    <ul className="mt-3 divide-y-2 divide-border">
      {rows.map((r) => (
        <li key={r.read.receipt} className="py-3">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <span className="text-base font-semibold">{keepWhole(nameOf(r.read))}</span>{" "}
            {r.caseId ? (
              <Link href={`/cases/${r.caseId}`} className="link inline-flex min-h-11 items-center text-base">
                See it on the case
              </Link>
            ) : null}
          </div>{" "}
          {r.caseId ? null : noStep(r.read) ? (
            <p className="mt-1 text-base text-soft">
              {keepWhole(`Saved to your account. No case here has a step for Form ${r.read.form}, so we follow this receipt by email instead.`)}{" "}
              <Link href="/settings?tab=uscis-account" className="link">
                See what you saved
              </Link>
            </p>
          ) : (
            <>
              <p className="mt-1 text-base text-soft">{r.note ?? "None of your cases holds this receipt yet."}</p>{" "}
              {waiting && r.clash ? (
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
                  {clientOpen ? (
                    <>
                      <Button variant="outline" disabled={busy} onClick={() => void placeOnFamily(r.read, "spouse")}>
                        It&apos;s my spouse&apos;s
                      </Button>{" "}
                      <Button variant="outline" disabled={busy} onClick={() => void placeOnFamily(r.read, "child")}>
                        It&apos;s my child&apos;s
                      </Button>{" "}
                    </>
                  ) : null}
                  <Link href="/cases" className="link inline-flex min-h-11 items-center text-base">
                    Open your case
                  </Link>
                </div>
              ) : waiting ? (
                <RoadNumberForm
                  initialNumber={r.read.receipt}
                  initialForm={carriedReceipt(r.read.receipt, r.read.form)?.form ?? null}
                  className="mt-3"
                  quiet
                  onAdded={() => void place(r.read)}
                />
              ) : clientOpen ? (
                <PasteCasePicker form={r.read.form} busy={busy} onPick={(caseId) => void place(r.read, caseId)} />
              ) : (
                <p className="mt-1 text-base text-soft">
                  Put the receipt number on its case, then press{" "}
                  <button type="button" className="link font-semibold" disabled={busy} onClick={() => void place(r.read)}>
                    Save again
                  </button>
                  .
                </p>
              )}
            </>
          )}
        </li>
      ))}
    </ul>
  );
}
