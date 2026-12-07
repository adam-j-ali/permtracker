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
 * The fields a kind uses: a case its DOL case number, a receipt its receipt number, a block its block and maybe one
 * form, a bulletin line its category and country. The rest stay absent.
 */
export const telegramTarget = {
  caseNumber: v.optional(v.string()),
  receipt: v.optional(v.string()),
  block: v.optional(v.string()),
  form: v.optional(v.string()),
  category: v.optional(v.string()),
  country: v.optional(v.string()),
};

export interface TelegramTarget {
  kind: TelegramKind;
  caseNumber?: string;
  receipt?: string;
  block?: string;
  form?: string;
  category?: string;
  country?: string;
}

/** True when two targets name the same thing to follow (a block's form is part of it). */
export function sameTarget(a: TelegramTarget, b: TelegramTarget): boolean {
  return (
    a.kind === b.kind &&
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
      return { receipt: t.receipt };
    case "block":
      return t.form ? { block: t.block, form: t.form } : { block: t.block };
    case "bulletin":
      return { category: t.category, country: t.country };
  }
}
