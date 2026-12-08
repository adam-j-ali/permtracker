/**
 * The day message's inputs worked out from the day's readings (src/app/api/telegram-daily/route.ts): the PERM letters
 * and appeals, the employers DOL certified the most for, and the received months of the USCIS sample's approvals.
 * Plain functions, so the unit project tests them.
 */

import { receiptBlock } from "@convex/lib/receiptBlocks";
import { SITE_URL } from "@/lib/constants/site";
import { canonicalStatus } from "@/lib/caseStatusVocabulary";
import { entityHref } from "@/lib/entityPayload";
import type { CaseChange } from "@/lib/db/changes";
import type { PermSteps } from "@/lib/telegramDaily";
import type { DecisionRow } from "@/lib/uscisDecisions";

/** DOL's PERM status words for a letter or an appeal, and the step each is (src/lib/permStatus.ts). */
const STEP_OF: Record<string, keyof PermSteps> = {
  "RFI ISSUED": "rfi",
  "PENDING AUDIT RESPONSE": "audit",
  "SUPERVISED RECRUITMENT": "supervised",
  "APPLICATION ON HOLD": "onHold",
  "RECONSIDERATION APPEALS": "appeals",
  "REQUEST FOR REVIEW": "appeals",
  "BALCA APPEALS": "appeals",
};

/** The day's PERM letters and appeals: each case that moved into one of those statuses today. */
export function permStepsOf(changes: readonly CaseChange[]): PermSteps {
  const out: PermSteps = { rfi: 0, audit: 0, supervised: 0, onHold: 0, appeals: 0 };
  for (const c of changes) {
    if (c.program !== "perm") continue;
    const step = STEP_OF[canonicalStatus(c.toStatus)];
    if (step && canonicalStatus(c.fromStatus) !== canonicalStatus(c.toStatus)) out[step] += 1;
  }
  return out;
}

/** The employers with the most PERM certifications today, names as the database gives them (withheld names masked). */
export function topCertifiers(changes: readonly CaseChange[], limit = 5): { name: string; url: string; n: number }[] {
  const by = new Map<string, { name: string; slug: string; n: number }>();
  for (const c of changes) {
    if (c.program !== "perm" || canonicalStatus(c.toStatus) !== "CERTIFIED" || !c.employerSlug || !c.employerName) continue;
    const e = by.get(c.employerSlug) ?? { name: c.employerName, slug: c.employerSlug, n: 0 };
    e.n += 1;
    by.set(c.employerSlug, e);
  }
  return [...by.values()]
    .filter((e) => e.n >= 2)
    .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name))
    .slice(0, limit)
    .map((e) => ({ name: e.name, url: `${SITE_URL}${entityHref("employer", e.slug)}`, n: e.n }));
}

/** The day's USCIS approvals by the month their block was received. */
export function approvalsByReceived(rows: readonly DecisionRow[], spans: Readonly<Record<string, { _received_from?: unknown }>>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of rows) {
    if (r.grp !== "approved") continue;
    const block = receiptBlock(r.receipt);
    const from = block ? spans[block]?._received_from : undefined;
    if (typeof from !== "string" || !/^\d{4}-\d{2}/.test(from)) continue;
    const month = from.slice(0, 7);
    out[month] = (out[month] ?? 0) + 1;
  }
  return out;
}
