/**
 * The person's own H-1B as three steps: the LCA, the I-129 petition and the time in status. Each is done once it closed,
 * the one in hand is where the person is, and with none in hand the first not done is (as on the green card road). A
 * request for evidence is part of the petition: its line says when the answer is due, then that it was answered. A denied
 * petition stops there, and the dates it asked for never put the person in status.
 */
import { longDate } from "../months";
import { REQUEST_NOTICE_NAMES, requestNoticeOf, rfeEntriesOn, type RequestNotice } from "../perm/rfeForms";
import { petitionRevokedOn } from "../laterDecisions";
import { h1bDeniedOn } from "../perm/workVisa";
import { nonBlankString } from "../readValues";

export type H1bStepState = "done" | "now" | "ahead";
export interface H1bStep {
  key: "lca" | "petition" | "status";
  name: string;
  state: H1bStepState;
  note: string;
  /** The day the step began, for "days in": the LCA's or the petition's filing, the first day in status. */
  started: string | null;
}

/** DOL prints its statuses in capitals: read as a sentence. */
const sentence = (s: string) => (s === s.toUpperCase() ? s.charAt(0) + s.slice(1).toLowerCase() : s);

/** An H-1B's requests for evidence on its petition (I-129), oldest first. */
export function h1bRequests(c: Record<string, unknown>): { received: string; due: string | null; answered: string | null; notice: RequestNotice | null }[] {
  const entries = Array.isArray(c.rfeEntries) ? (c.rfeEntries as { form?: string; notice?: string; receivedDate?: string; responseDueDate?: string; responseSubmittedDate?: string }[]) : [];
  return rfeEntriesOn(entries, "I-129")
    .flatMap((e) => {
      const received = nonBlankString(e.receivedDate);
      return received ? [{ received, due: nonBlankString(e.responseDueDate), answered: nonBlankString(e.responseSubmittedDate), notice: requestNoticeOf(e) }] : [];
    })
    .sort((a, b) => a.received.localeCompare(b.received));
}

/** What the petition's line says about its newest request, the open one first; null with none. */
function requestNote(c: Record<string, unknown>): string | null {
  const all = h1bRequests(c);
  const one = all.find((r) => !r.answered) ?? all[all.length - 1];
  if (!one) return null;
  if (one.answered) return `${one.notice ? `N${REQUEST_NOTICE_NAMES[one.notice].slice(1)}` : "Request for evidence"} answered ${longDate(one.answered)}`;
  return one.due ? `Answer to USCIS due ${longDate(one.due)}` : one.notice ? `USCIS sent a ${REQUEST_NOTICE_NAMES[one.notice]}` : "USCIS asked for evidence";
}

export function h1bSteps(c: Record<string, unknown>, today: string): H1bStep[] {
  const lca = nonBlankString(c.lcaCaseNumber);
  const receipt = nonBlankString(c.h1bReceiptNumber);
  const certified = nonBlankString(c.lcaCertificationDate);
  const filed = nonBlankString(c.h1bFilingDate);
  const denied = h1bDeniedOn(c);
  const revoked = petitionRevokedOn(c);
  const approved = denied || revoked ? null : nonBlankString(c.h1bApprovalDate);
  const start = nonBlankString(c.h1bStartDate);
  const end = nonBlankString(c.h1bEndDate);
  const lcaStatus = nonBlankString(c.liveStatus);
  // USCIS takes no H-1B petition without a certified LCA, so a case with a petition is past it, unless DOL's own status
  // for the number says otherwise (a new LCA beside an older petition).
  const begun = !!start && start <= today;
  const petitioned = !!receipt || !!filed || !!approved || begun;
  const lcaDone = !!certified || /CERTIFIED/i.test(lcaStatus ?? "") || (!lcaStatus && petitioned);
  // A stay that has begun was approved first, whatever the case doesn't record. One recorded as filed and not yet
  // approved is a later petition (an extension, a new employer), and stays open beside it.
  const grantedBefore = begun && !receipt && !filed && !denied && !revoked;
  const raw = [
    { key: "lca" as const, name: "LCA", done: lcaDone, open: !!lca && !lcaDone, started: nonBlankString(c.lcaFilingDate),
      note: certified ? `Certified ${longDate(certified)}` : lcaStatus ? sentence(lcaStatus) : lcaDone ? "Before the petition" : lca ? "Filed" : "The number starts this step" },
    { key: "petition" as const, name: "I-129 petition", done: !!approved || grantedBefore, open: !approved && (!!receipt || !!filed || !!denied || !!revoked), started: denied || revoked ? null : filed,
      note: revoked ? `Approval revoked ${longDate(revoked)}` : denied ? `Denied ${longDate(denied)}` : approved ? `Approved ${longDate(approved)}` : grantedBefore ? "Before the stay began" : (requestNote(c) ?? (filed ? `Filed ${longDate(filed)}` : receipt ? "Filed" : "Ahead")) },
    { key: "status" as const, name: "In H-1B status", done: !denied && ((!!end && end < today) || (!!revoked && !!start && start <= revoked)), open: !denied && !revoked && !!start && start <= today && (!end || end >= today), started: start,
      note: denied ? "Ahead" : revoked ? (start && start <= revoked ? `From ${longDate(start)}` : "Ahead") : end ? `Through ${longDate(end)}` : start ? `From ${longDate(start)}` : "Ahead" },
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
