/**
 * How an account found the site (the browser's record, convex/lib/visit.ts, and the person's own answer): what the
 * database keeps and how the owner reads it.
 */
import { v } from "convex/values";

import { formatMonthDay } from "../../src/lib/dolFormat";
import { pageName } from "../../src/lib/siteMap";
import { HEARD_CHOICES, type FoundUs } from "./visit";

export const visitFields = {
  site: v.optional(v.string()),
  page: v.optional(v.string()),
  campaign: v.optional(v.string()),
  firstDay: v.optional(v.string()),
  visitDays: v.optional(v.number()),
};

export const heardValidator = v.union(
  v.literal("google"),
  v.literal("assistant"),
  v.literal("friend"),
  v.literal("group"),
  v.literal("email"),
  v.literal("other"),
  v.literal("skipped"),
);

export const foundUsValidator = v.object({ ...visitFields, heard: v.optional(heardValidator) });

function siteName(host: string): string {
  return /(^|\.)google\.[a-z.]+$/.test(host) ? "Google" : host.replace(/^www\./, "");
}

export const NOT_KNOWN = "How they found us: not known.";

/** The account's record in a sentence, for the owner's notes and the admin's list. */
export function foundUsLine(found: FoundUs | undefined): string {
  const said = found?.heard && found.heard !== "skipped" ? HEARD_CHOICES[found.heard] : null;
  const answer = said ? `Their answer to how they heard of us: ${said}.` : "";
  if (!found?.firstDay) return answer || NOT_KNOWN;
  const through = found.site ? `Found us through ${siteName(found.site)}` : "Came with no other site named";
  const parts = [
    through,
    found.page ? `first page: ${pageName(found.page) ?? found.page}` : null,
    found.campaign ? `from a link marked ${found.campaign}` : null,
    `first visit ${formatMonthDay(found.firstDay)}`,
    found.visitDays && found.visitDays > 1 ? `back on ${found.visitDays - 1} other ${found.visitDays === 2 ? "day" : "days"}` : null,
  ];
  return [`${parts.filter(Boolean).join(", ")}.`, answer].filter(Boolean).join(" ");
}
