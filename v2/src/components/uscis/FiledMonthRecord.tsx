"use client";

import Link from "next/link";

import { KeepWhole } from "@/components/ui/keep-whole";
import { ChoiceBox } from "@/components/ui/time-frame";
import { patchAddress, useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import { askLine, monthLines, pastUsualLine, type FiledRecord, type UsualWait } from "@/lib/filedMonths";
import { monthYear } from "@convex/lib/months";

/** The address's name for the reader's own filing month; nothing picked is saved or sent. */
const PARAM = "filed";

/**
 * What happened to everyone who filed the month the reader did: where their cases stand, what became of them in the
 * last weeks, and, once the month is past USCIS's median, when USCIS takes a question. What happened, never what will.
 */
export function FiledMonthRecord({
  record,
  usual,
  posted,
  opened = null,
}: {
  record: Pick<FiledRecord, "form" | "asOf" | "to" | "days" | "months">;
  usual: UsualWait | null;
  posted: { on: string; cutoffs: string[] } | null;
  /** The month a shared link names, picked until the reader picks another. */
  opened?: string | null;
}) {
  const asked = useUrlSearchParams().get(PARAM) ?? opened;
  const got = record.months.find((m) => m.month === asked) ?? null;
  const past = got && pastUsualLine(usual, got.month, record.asOf);
  const ask = got && askLine(record.form, got.month, posted);
  return (
    <div className="object mt-5 max-w-3xl p-5 sm:p-6">
      <ChoiceBox label="The month you filed" value={got?.month ?? ""} onChange={(v) => patchAddress({ [PARAM]: v || null })}>
        <option value="">Pick a month </option>
        {record.months.map((m) => (
          <option key={m.month} value={m.month}>{`${monthYear(m.month)} `}</option>
        ))}
      </ChoiceBox>{" "}
      <div aria-live="polite">
        {got ? (
          <div className="mt-4 space-y-2 text-base leading-relaxed">
            {monthLines(record, got).map((line) => (
              <p key={line}>
                <KeepWhole>{line}</KeepWhole>
              </p>
            ))}
            {past ? (
              <div className="mt-4 border-t-2 border-border pt-4">
                <h4 className="font-heading text-lg font-bold">Past the usual wait</h4>{" "}
                <p className="mt-1">
                  <KeepWhole>{past}</KeepWhole>
                </p>{" "}
                {ask ? (
                  <p className="mt-2">
                    <KeepWhole>{ask}</KeepWhole>
                  </p>
                ) : null}{" "}
                <p>
                  <Link href={`/tools/uscis-case-inquiry?form=${record.form}`} className="link inline-flex min-h-11 items-center font-bold">
                    See the day you can ask USCIS about your case
                  </Link>
                </p>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
