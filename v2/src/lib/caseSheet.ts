/**
 * One case on one page, for the file: its numbers, every date it holds in the road's order, and the deadlines ahead.
 * The dates and labels are the timeline's own (src/lib/timeline) or the work visa's (convex/lib/perm/workVisa.ts), and
 * the deadlines are the dashboard's (convex/lib/dashboardHelpers.ts), so the sheet never says a date the app doesn't.
 */
import { requestNoticeOf } from "@convex/lib/perm/rfeForms";
import { extractDeadlines } from "@convex/lib/dashboardHelpers";

import { WORK_VISA_FIELD_LABELS, caseTypeOf, workVisaFieldLabel } from "@/lib/perm";
import { extractMilestones } from "@/lib/timeline/milestones";
import type { CaseWithDates, Stage } from "@/lib/timeline/types";

export interface SheetLine {
  label: string;
  value: string;
}
export interface SheetGroup {
  title: string;
  /** `value` is an ISO day. */
  dates: SheetLine[];
}
export interface CaseSheet {
  numbers: SheetLine[];
  groups: SheetGroup[];
  deadlines: { label: string; date: string; daysUntil: number }[];
}

const NUMBERS: readonly [string, string][] = [
  ["pwdCaseNumber", "Wage request"],
  ["eta9089CaseNumber", "ETA 9089"],
  ["i130ReceiptNumber", "I-130 receipt"],
  ["i140ReceiptNumber", "I-140 receipt"],
  ["i485ReceiptNumber", "I-485 receipt"],
  ["eadReceiptNumber", "Work permit receipt"],
  ["apReceiptNumber", "Travel document receipt"],
];

const GROUPS: readonly { title: string; stages: readonly Stage[] }[] = [
  { title: "Prevailing wage", stages: ["pwd"] },
  { title: "Recruitment", stages: ["recruitment"] },
  { title: "ETA 9089", stages: ["eta9089"] },
  { title: "I-130", stages: ["i130"] },
  { title: "I-140", stages: ["i140"] },
  { title: "Green card in the US", stages: ["i485"] },
  { title: "Visa at a consulate", stages: ["consular"] },
  { title: "The card", stages: ["complete"] },
];

interface Entry {
  notice?: string | null;
  receivedDate?: string | null;
  responseSubmittedDate?: string | null;
}

const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

export function caseSheet(c: Record<string, unknown>, today: string): CaseSheet {
  const deadlines = extractDeadlines(c as unknown as Parameters<typeof extractDeadlines>[0], today)
    .map(({ label, date, daysUntil }) => ({ label, date, daysUntil }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const kind = caseTypeOf(c as Parameters<typeof caseTypeOf>[0]);
  if (kind !== "green-card") {
    const held = (Object.keys(WORK_VISA_FIELD_LABELS) as (keyof typeof WORK_VISA_FIELD_LABELS)[])
      .filter((f) => text(c[f]))
      .map((f) => ({ number: f.endsWith("Number"), label: workVisaFieldLabel(f, kind), value: text(c[f]) }));
    const line = ({ label, value }: SheetLine) => ({ label, value });
    const dates = held.filter((h) => !h.number).map(line);
    return { numbers: held.filter((h) => h.number).map(line), groups: dates.length ? [{ title: "Dates", dates }] : [], deadlines };
  }

  const dates = extractMilestones(c as CaseWithDates).filter((m) => !m.isCalculated);
  const requests = (entries: unknown, name: string, noticeName = name): { stage: Stage; label: string; date: string }[] =>
    (Array.isArray(entries) ? (entries as Entry[]) : []).flatMap((e) => [
      ...(e.receivedDate ? [{ stage: "eta9089" as Stage, label: `${requestNoticeOf(e) ? noticeName : name} received`, date: e.receivedDate }] : []),
      ...(e.responseSubmittedDate ? [{ stage: "eta9089" as Stage, label: `${requestNoticeOf(e) ? noticeName : name} answered`, date: e.responseSubmittedDate }] : []),
    ]);
  const audits = requests(c.rfiEntries, "DOL's request");
  const all = [...dates.filter((m) => m.stage !== "rfi" && m.stage !== "rfe"), ...audits];
  const groups = GROUPS.map(({ title, stages }) => ({
    title,
    dates: all
      .filter((m) => stages.includes(m.stage))
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((m) => ({ label: m.label, value: m.date })),
  })).filter((g) => g.dates.length > 0);
  // USCIS's requests can be on any form, so they stand on their own.
  const rfes = requests(c.rfeEntries, "USCIS's request", "USCIS's notice of intent").map((r) => ({ label: r.label, value: r.date }));
  if (rfes.length) groups.push({ title: Array.isArray(c.rfeEntries) && c.rfeEntries.some((e) => requestNoticeOf(e as { notice?: string })) ? "What USCIS asked" : "Requests for evidence", dates: rfes });

  return {
    numbers: NUMBERS.filter(([f]) => text(c[f])).map(([f, label]) => ({ label, value: text(c[f]) })),
    groups,
    deadlines,
  };
}
