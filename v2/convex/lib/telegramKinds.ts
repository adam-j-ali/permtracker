/**
 * What a Telegram alert can follow (convex/telegramAlerts.ts): each alert topic with a Telegram id in ALERT_TOPICS
 * (convex/lib/alertTopics.ts, the one list), one field set per kind. Shared by the schema's two tables and the module,
 * so a link and the follow it becomes can't disagree.
 */
import { v } from "convex/values";

import { ALERT_TOPICS, type TopicTelegramKind } from "./alertTopics";

export type TelegramKind = TopicTelegramKind;
// Once each: a topic riding on another's follow (the match on the case) names that follow's kind.
export const TELEGRAM_KINDS: readonly TelegramKind[] = [
  ...new Set(Object.values(ALERT_TOPICS).flatMap((t): TelegramKind[] => (t.telegram === null ? [] : [t.telegram]))),
];

export const telegramKind = v.union(...TELEGRAM_KINDS.map((k) => v.literal(k)));

/**
 * The fields a kind uses: a case its DOL case number, a receipt its receipt number and maybe the form the person named
 * it by, a block its block and maybe one form, a bulletin line its category and country, a queue alert its queue and filing month, a USCIS month its
 * form and filing month, an employer its page's
 * slug and the name our records give it (looked up by the link's route, never taken from the form). The rest stay
 * absent.
 */
export const telegramTarget = {
  caseNumber: v.optional(v.string()),
  receipt: v.optional(v.string()),
  block: v.optional(v.string()),
  form: v.optional(v.string()),
  category: v.optional(v.string()),
  country: v.optional(v.string()),
  /** "perm", "pwd-oews" or "pwd-nonoews" (convex/lib/mailKinds.ts DolQueue). */
  queue: v.optional(v.string()),
  /** "YYYY-MM". */
  filingMonth: v.optional(v.string()),
  /** The employer page's slug. */
  employer: v.optional(v.string()),
  employerName: v.optional(v.string()),
};

export interface TelegramTarget {
  kind: TelegramKind;
  caseNumber?: string;
  receipt?: string;
  block?: string;
  form?: string;
  category?: string;
  country?: string;
  queue?: string;
  filingMonth?: string;
  employer?: string;
  employerName?: string;
}

/**
 * True when two targets name the same thing to follow (a block's form is part of it). A queue alert is one per queue,
 * whatever the month, as the email is: a new month replaces the old one, and a USCIS month is one per form the same way. An employer is its slug; its name is words.
 * A receipt is its number: the form a person names it by is a label, so one receipt is never followed twice.
 */
export function sameTarget(a: TelegramTarget, b: TelegramTarget): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === "queue") return a.queue === b.queue;
  if (a.kind === "month") return a.form === b.form;
  if (a.kind === "employer") return a.employer === b.employer;
  if (a.kind === "receipt") return a.receipt === b.receipt;
  return (
    a.caseNumber === b.caseNumber &&
    a.receipt === b.receipt &&
    a.block === b.block &&
    a.form === b.form &&
    a.category === b.category &&
    a.country === b.country
  );
}

/** Only a target's own fields, the rest dropped: what a link stores and a follow copies. */
export function targetFields(t: TelegramTarget): Omit<TelegramTarget, "kind"> {
  switch (t.kind) {
    case "case":
      return { caseNumber: t.caseNumber };
    case "receipt":
      // The form the person named it by, when they did (convex/telegramAlerts.ts `parseChatText`).
      return t.form ? { receipt: t.receipt, form: t.form } : { receipt: t.receipt };
    case "block":
      return t.form ? { block: t.block, form: t.form } : { block: t.block };
    case "bulletin":
      return { category: t.category, country: t.country };
    case "queue":
      return { queue: t.queue, filingMonth: t.filingMonth };
    case "month":
      return { form: t.form, filingMonth: t.filingMonth };
    case "employer":
      return { employer: t.employer, employerName: t.employerName };
  }
}

/** The key a queue or USCIS month follow's one message is claimed under (`toldKeys`), so two runs at once send it once. */
export const QUEUE_TOLD = "queue-reached";
