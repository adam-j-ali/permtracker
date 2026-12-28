"use client";

import { useId, useMemo, useState } from "react";
import { WarningIcon } from "@phosphor-icons/react";

import { longDate } from "@convex/lib/months";
import { DateInput } from "@/components/forms/DateInput";
import { Label } from "@/components/ui/label";
import { DateRuler } from "@/components/tools/DateRuler";
import { RuleNotes } from "@/components/tools/RuleNotes";
import { calculatePriorityDateRetention, RETENTION_DAYS, type RetentionResult } from "@/lib/perm";
import { formatInt } from "@/lib/format";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { readerToday } from "@/lib/readerToday";

type Outcome = { kind: "error"; error: string } | { kind: "ok"; r: RetentionResult; warnings: string[] };

/**
 * Priority date retention and I-485 portability, from three dates.
 *
 * The I-140 approval date is the only required input. The I-485 receipt
 * date adds the portability clock; an employer withdrawal date is judged
 * against the 180 days. The verdict on the priority date is the rule's,
 * with its citation, and the sentence under it says what the rule does not
 * decide.
 */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** "June 30, 2026", with no time zone arithmetic, so every reader sees the same day. */
const long = (iso: string) => longDate(iso) ?? iso;

export function PriorityDateRetentionCalculator() {
  const approvedId = useId();
  const i485Id = useId();
  const withdrewId = useId();
  const [approved, setApproved] = useState("");
  const [i485, setI485] = useState("");
  const [withdrew, setWithdrew] = useState("");
  const today = useMemo(() => readerToday(), []);

  const result = useMemo((): Outcome | null => {
    if (!DATE_RE.test(approved)) return null;
    try {
      const r = calculatePriorityDateRetention({
        i140Approved: approved,
        ...(DATE_RE.test(i485) ? { i485Filed: i485 } : {}),
        ...(DATE_RE.test(withdrew) ? { employerWithdrew: withdrew } : {}),
      });
      const warnings: string[] = [];
      if (r.withdrawal?.beforeApproval) {
        warnings.push("The withdrawal date is before the approval date, and a petition withdrawn first isn't approved. Check both dates.");
      }
      return { kind: "ok", r, warnings };
    } catch {
      return { kind: "error", error: "Enter dates as YYYY-MM-DD." };
    }
  }, [approved, i485, withdrew]);

  return (
    <div className="object p-5 sm:p-8">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 [&>*]:min-w-0">
        <div>
          <Label htmlFor={approvedId}><KeepWhole>{"I-140 approval date"}</KeepWhole></Label>{" "}
          <DateInput id={approvedId} value={approved} onChange={(e) => setApproved(e.target.value)} className="mt-1.5" />
        </div>{" "}
        <div>
          <Label htmlFor={i485Id}><KeepWhole>{"I-485 receipt date (optional)"}</KeepWhole></Label>{" "}
          <DateInput id={i485Id} value={i485} onChange={(e) => setI485(e.target.value)} className="mt-1.5" />
        </div>{" "}
        <div>
          <Label htmlFor={withdrewId}>Employer withdrew or closed (optional)</Label>{" "}
          <DateInput id={withdrewId} value={withdrew} onChange={(e) => setWithdrew(e.target.value)} className="mt-1.5" />
        </div>
      </div>{" "}

      <DateRuler
        className="mt-6"
        remind="Approved I-140"
        from={result?.kind === "ok" ? approved : null}
        to={result?.kind === "ok" ? result.r.withdrawalSafeFrom : null}
        fromLabel="I-140 approved"
        toLabel={`A withdrawal can't revoke it (day ${RETENTION_DAYS})`}
        today={today}
        leftWord="to go"
        marks={
          result?.kind === "ok" && result.r.withdrawal && !result.r.withdrawal.beforeApproval
            ? [{ at: result.r.withdrawal.on, label: "Employer withdrew", tone: result.r.withdrawal.autoRevokes ? "warn" : "good" }]
            : []
        }
        emptyHint="Enter the I-140 approval date"
      />{" "}

      {result?.kind === "error" ? (
        <p className="mt-5 flex items-start gap-2 bg-tint p-3 text-sm border-2 border-border">
          <WarningIcon size={18} weight="bold" className="mt-0.5 shrink-0" aria-hidden="true" /> {result.error}
        </p>
      ) : null}{" "}

      {result?.kind === "ok" ? (
        <div className="mt-4">
          {result.warnings.map((w) => (
            <p key={w} className="mb-3 flex items-start gap-2 bg-tint p-3 text-sm border-2 border-border">
              <WarningIcon size={18} weight="bold" className="mt-0.5 shrink-0" aria-hidden="true" /> {w}
            </p>
          ))}{" "}
          <dl className="border-t-2 border-border">
            {result.r.portableFrom ? (
              <div className="grid grid-cols-1 gap-y-1 border-b-2 border-border [&>*]:min-w-0 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-baseline sm:gap-x-4">
                <dt className="text-base">The job can change to a same-or-similar one under 204(j) from ({RETENTION_DAYS}<KeepWhole>{" days after the I-485 was filed)"}</KeepWhole></dt>{" "}
                <dd className="font-heading text-xl font-bold tabular-nums">{long(result.r.portableFrom)}</dd>
              </div>
            ) : null}{" "}
            {result.r.withdrawal && !result.r.withdrawal.beforeApproval ? (
              <div className="grid grid-cols-1 gap-y-1 border-b-2 border-border [&>*]:min-w-0 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-baseline sm:gap-x-4">
                <dt className="text-base">
                  A withdrawal on {long(result.r.withdrawal.on)}, {formatInt(result.r.withdrawal.daysAfterApproval)} days after approval
                </dt>{" "}
                <dd className={`font-heading text-xl font-bold ${result.r.withdrawal.autoRevokes ? "text-muted-foreground" : ""}`}>
                  {keepWhole(result.r.withdrawal.autoRevokes ? "Revokes the I-140 automatically" : "Doesn't revoke the I-140")}
                </dd>
              </div>
            ) : null}{" "}
            {result.r.priorityDateRetained ? (
              <div className="grid grid-cols-1 gap-y-1 border-b-2 border-border [&>*]:min-w-0 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-baseline sm:gap-x-4">
                <dt className="text-base"><KeepWhole>{"The priority date, for a future EB-1, EB-2 or EB-3 petition"}</KeepWhole></dt>{" "}
                <dd className="font-heading text-xl font-bold">Retained</dd>
              </div>
            ) : null}
          </dl>{" "}
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
            An approved petition&apos;s date is retained unless USCIS revoked the approval for fraud, willful misrepresentation, material error, or an invalidated
            labor certification, which the dates can&apos;t tell. USCIS decides on Supplement J whether a new job is
            &ldquo;same or similar&rdquo;, and arithmetic can&apos;t settle it.
          </p>{" "}
          <RuleNotes items={result.r.citations} />
        </div>
      ) : null}
    </div>
  );
}
