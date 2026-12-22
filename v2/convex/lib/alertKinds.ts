/**
 * The kinds of alert that leave through `deliverAlert` (convex/lib/alertDelivery.ts), said once.
 *
 * The same list had five copies: the outbox table's column, the outbox's and the admin panel's argument
 * validators, the delivery type and the opt-out helper's type. A kind added to some of them and not the others
 * typechecked and failed at runtime, so every one of them now reads this validator or its type.
 */
import { v, type Infer } from "convex/values";

export const alertKindValidator = v.union(
  v.literal("case"),
  v.literal("queue"),
  v.literal("bulletin"),
  v.literal("employer"),
  // A PERM that may follow a watched wage request (convex/pipelineMatches.ts).
  v.literal("match"),
  // A watched USCIS receipt's status change (convex/uscisAlerts.ts).
  v.literal("uscis"),
  // News about a followed USCIS receipt block (convex/blockAlerts.ts).
  v.literal("block"),
  // USCIS reaching a followed form's filing month (convex/monthAlerts.ts).
  v.literal("month"),
  // A new posted processing time for a followed form or field office (convex/postedAlerts.ts).
  v.literal("posted"),
  // A policy change recorded in a kind someone follows (convex/policyAlerts.ts).
  v.literal("policy"),
);

export type AlertKind = Infer<typeof alertKindValidator>;

/** Every kind, for a check that walks them all. */
export const ALERT_KINDS = alertKindValidator.members.map((m) => m.value) as readonly AlertKind[];
