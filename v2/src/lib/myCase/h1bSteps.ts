/**
 * The person's own H-1B as three steps: the LCA, the I-129 petition and the time in status. Each is done once it closed,
 * the one in hand is where the person is, and with none in hand the first not done is (as on the green card road).
 */
import { longDate } from "@convex/lib/months";

export type H1bStepState = "done" | "now" | "ahead";
export interface H1bStep {
  key: "lca" | "petition" | "status";
  name: string;
  state: H1bStepState;
  note: string;
  /** The day the step began, for "days in": the LCA's or the petition's filing, the first day in status. */
  started: string | null;
}

const text = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);
/** DOL prints its statuses in capitals: read as a sentence. */
const sentence = (s: string) => (s === s.toUpperCase() ? s.charAt(0) + s.slice(1).toLowerCase() : s);

export function h1bSteps(c: Record<string, unknown>, today: string): H1bStep[] {
  const lca = text(c.lcaCaseNumber);
  const receipt = text(c.h1bReceiptNumber);
  const certified = text(c.lcaCertificationDate);
  const filed = text(c.h1bFilingDate);
  const approved = text(c.h1bApprovalDate);
  const start = text(c.h1bStartDate);
  const end = text(c.h1bEndDate);
  const lcaStatus = text(c.liveStatus);
  const lcaDone = !!certified || /CERTIFIED/i.test(lcaStatus ?? "");
  const raw = [
    { key: "lca" as const, name: "LCA", done: lcaDone, open: !!lca && !lcaDone, started: text(c.lcaFilingDate),
      note: certified ? `Certified ${longDate(certified)}` : lcaStatus ? sentence(lcaStatus) : lca ? "Filed" : "Its number starts it" },
    { key: "petition" as const, name: "I-129 petition", done: !!approved, open: !approved && (!!receipt || !!filed), started: filed,
      note: approved ? `Approved ${longDate(approved)}` : filed ? `Filed ${longDate(filed)}` : receipt ? "Filed" : "Ahead" },
    { key: "status" as const, name: "In H-1B status", done: !!end && end < today, open: !!start && start <= today && (!end || end >= today), started: start,
      note: end ? `Through ${longDate(end)}` : start ? `From ${longDate(start)}` : "Ahead" },
  ];
  const anyOpen = raw.some((s) => s.open);
  const firstLeft = raw.findIndex((s) => !s.done);
  return raw.map((s, i) => ({
    key: s.key,
    name: s.name,
    note: s.note,
    started: s.started,
    state: s.done ? "done" : s.open || (!anyOpen && i === firstLeft) ? "now" : "ahead",
  }));
}
