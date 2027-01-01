/**
 * What most PERMs never have, said in a line each on a person's own case: DOL's audit, its requests for information,
 * what follows a denial, and supervised recruitment. The rows on the PERM step and the folds of its page read this list.
 * Every due day is the deadline rules' own; an answer or a decision ends it here as it ends the reminder.
 */
import { shortDate } from "@convex/lib/months";
import { auditAsOne, openAudit } from "@convex/lib/perm/deadlines/auditAnswer";
import { dolReviewDeadlineDate, dolReviewLapsed, type DolReviewDeadlineType } from "@convex/lib/perm/deadlines/dolReviewDeadlines";
import { SUPERVISED_FIELDS, type DolReviewFacts } from "@convex/lib/dolReviewSteps";
import { rfiEnded } from "@convex/lib/perm/openRequests";
import type { BoldPictureName } from "@/lib/boldPictures";
import { denialLine } from "@/lib/forms/denialLine";
import type { DenialReviewInput, DolReviewInput } from "@convex/lib/perm/calculators/denialReview";
import { daysBetween } from "@/lib/time";

import { OWN_PERM_DAYS, PERM_AUDIT_DAYS, PERM_DENIAL_DAYS, type PermDayField } from "./permDays";

export type PermSubject = "audit" | "questions" | "denial" | "supervised";

/** Each subject as its fold asks about it, and as its row names it once the case holds something of it. */
export const PERM_SUBJECTS: Record<PermSubject, { ask: string; held: string; picture: BoldPictureName }> = {
  audit: { ask: "If DOL audited the PERM", held: "DOL audited the PERM", picture: "find" },
  questions: { ask: "If DOL asked for more information", held: "DOL asked for more information", picture: "email" },
  denial: { ask: "If DOL denied the PERM", held: "After the denial", picture: "gavel" },
  supervised: { ask: "If DOL is supervising the recruitment", held: "DOL is supervising the recruitment", picture: "shield" },
};

export interface PermRow {
  subject: PermSubject;
  /** The box the row opens, by its path on the case. */
  field: string;
  said: string;
}

interface DolRequest {
  receivedDate?: string;
  responseDueDate?: string;
  responseSubmittedDate?: string;
}

export type PermFacts = Partial<Record<PermDayField, string | null>> & { rfiEntries?: readonly DolRequest[] | null } & DolReviewFacts & DenialReviewInput & DolReviewInput;

const day = (iso: string) => shortDate(iso) ?? iso;
const sentences = (parts: readonly (string | null | undefined | false)[]) => parts.filter(Boolean).map((p) => `${p}.`).join(" ");
const due = (what: string, on: string, today: string) => `${what} ${on < today ? "was due" : "due"} ${day(on)}`;

function supervisedDue(type: DolReviewDeadlineType, what: string, c: PermFacts, today: string): string | null {
  const on = dolReviewDeadlineDate(type, c);
  return on && !dolReviewLapsed(type, c, daysBetween(today, on)) ? due(what, on, today) : null;
}

export function permRows(c: PermFacts, today: string): PermRow[] {
  // A letter kept as the audit's and again as a request due the same day is one letter.
  const one = auditAsOne(c as Parameters<typeof auditAsOne>[0]) as PermFacts;
  const rows: PermRow[] = [];

  if (PERM_AUDIT_DAYS.some((f) => one[f])) {
    const open = openAudit(c as Parameters<typeof openAudit>[0], today);
    rows.push({
      subject: "audit",
      field: PERM_AUDIT_DAYS[0],
      said: sentences([
        one.eta9089AuditDate && `Letter ${day(one.eta9089AuditDate)}`,
        one.eta9089AuditResponseDate ? `Answered ${day(one.eta9089AuditResponseDate)}` : open && due("Answer", open.due, today),
      ]),
    });
  }

  for (const request of one.rfiEntries ?? []) {
    const { receivedDate, responseDueDate, responseSubmittedDate } = request;
    rows.push({
      subject: "questions",
      field: `rfiEntries.${(c.rfiEntries ?? []).indexOf(request)}.receivedDate`,
      said: sentences([
        receivedDate && `Asked ${day(receivedDate)}`,
        responseSubmittedDate ? `Answered ${day(responseSubmittedDate)}` : responseDueDate && !rfiEnded(c, request) && due("Answer", responseDueDate, today),
      ]),
    });
  }

  // The denial's own day has its place on the step: this is what can be asked for after it, or was.
  const line = denialLine(c, "own", today);
  const asked = PERM_DENIAL_DAYS.filter((f) => f !== "eta9089DenialDate" && c[f]);
  if (c.eta9089DenialDate || asked.length > 0) {
    rows.push({
      subject: "denial",
      field: PERM_DENIAL_DAYS[0],
      said: line?.text ?? sentences((asked.length > 0 ? asked : PERM_DENIAL_DAYS.slice(0, 1)).map((f) => `${OWN_PERM_DAYS[f]} ${day(c[f]!)}`)),
    });
  }

  if (SUPERVISED_FIELDS.some((f) => c[f])) {
    rows.push({
      subject: "supervised",
      field: SUPERVISED_FIELDS[0],
      said: sentences([
        c.supervisedNoticeDate && `Letter ${day(c.supervisedNoticeDate)}`,
        c.supervisedReportSentDate
          ? `Report sent ${day(c.supervisedReportSentDate)}`
          : supervisedDue("supervised_report_due", "Report", c, today) ?? (c.supervisedAdSentDate ? `Draft ad sent ${day(c.supervisedAdSentDate)}` : supervisedDue("supervised_ad_due", "Draft ad", c, today)),
      ]),
    });
  }
  return rows;
}
