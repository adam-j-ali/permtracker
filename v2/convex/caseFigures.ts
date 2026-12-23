import type { Id } from "./_generated/dataModel";
import { internalQuery, type QueryCtx } from "./_generated/server";
import { v } from "convex/values";
import { countsLaterDates, laterDates } from "./lib/countedCaseDates";
import { caseBasisOf, i140CategoryFor, isFamilyBased, needsLaborCertification, PERSONAL_ONLY_BASES } from "./lib/perm/greenCard";

/**
 * The dates on the saved cases of accounts that chose to count them in the public figures (Settings, "Count my cases
 * in the public figures": userProfiles.countCaseDates, off unless switched on), for the hourly merge of reported cases
 * (scripts/build_reported_cases.py --from-convex, through GET /reported-export behind the server's secret).
 *
 * Dates, the I-140's category and premium processing only: never a name, an employer, a job, a case number, a note
 * or the account. The merge counts them in the figures and lists none of them, and each case counts once however
 * many people's cases an account holds. Employment-based cases only: these rows feed employment figures, and a
 * family-based case never counts in one.
 *
 * A case whose category needs no labor certification (lib/perm/greenCard.ts) sends no PERM date, so it never counts in
 * a PERM figure, even with PERM dates kept from before its category changed. Its I-140 counts by its own category,
 * which the merge already reads (EB-2 with a national interest waiver apart from EB-2, and EB-1's three kinds apart). An EB-4 or EB-5 case has no
 * I-140 category, because its petition is the I-360 or the I-526: it sends no I-140 date either.
 *
 * A date the person didn't enter, which reading their USCIS account filled in (convex/uscisAccountReads.ts), stays
 * out: the Privacy Policy says a reading is used to show their cases and alert them to changes, and names no figure.
 */

/** Accounts read per build, and cases. Far above today's use; a build past them counts the newest it reached. */
const PROFILES_CAP = 2_000;
const CASES_CAP = 4_000;
/** Account readings looked at for one person: a reading is one receipt. */
const READS_CAP = 500;

/** The fields each case holds because an account reading filled them, by case. */
async function filledByReading(ctx: QueryCtx, userId: Id<"users">): Promise<Map<Id<"cases">, Set<string>>> {
  const reads = await ctx.db.query("uscisAccountReads").withIndex("by_user", (q) => q.eq("userId", userId)).take(READS_CAP);
  const out = new Map<Id<"cases">, Set<string>>();
  for (const r of reads) {
    if (r.caseId && r.filled) out.set(r.caseId, new Set([...(out.get(r.caseId) ?? []), ...r.filled]));
  }
  return out;
}

export const caseFigureRowV = v.object({
  id: v.string(),
  updatedAt: v.number(),
  pwdFilingDate: v.optional(v.string()),
  pwdDeterminationDate: v.optional(v.string()),
  eta9089FilingDate: v.optional(v.string()),
  eta9089AuditDate: v.optional(v.string()),
  eta9089CertificationDate: v.optional(v.string()),
  eta9089DenialDate: v.optional(v.string()),
  i140FilingDate: v.optional(v.string()),
  i140ApprovalDate: v.optional(v.string()),
  i140DenialDate: v.optional(v.string()),
  i140Category: v.optional(v.string()),
  i140PremiumProcessing: v.optional(v.boolean()),
  // The steps after the I-140: only for an account that accepted the policy naming them (lib/countedCaseDates.ts).
  i485FilingDate: v.optional(v.string()),
  i485ReceiptDate: v.optional(v.string()),
  i485BiometricsDate: v.optional(v.string()),
  i485InterviewDate: v.optional(v.string()),
  i485ApprovalDate: v.optional(v.string()),
  i485DenialDate: v.optional(v.string()),
  eadApprovalDate: v.optional(v.string()),
  apApprovalDate: v.optional(v.string()),
  consularInterviewDate: v.optional(v.string()),
  cardReceivedDate: v.optional(v.string()),
});

export const exportForMerge = internalQuery({
  args: {},
  returns: v.array(caseFigureRowV),
  handler: async (ctx) => {
    const profiles = await ctx.db
      .query("userProfiles")
      .withIndex("by_count_case_dates", (q) => q.eq("countCaseDates", true))
      .take(PROFILES_CAP);
    const out: (typeof caseFigureRowV.type)[] = [];
    for (const p of profiles) {
      if (p.deletedAt !== undefined) continue;
      const later = countsLaterDates((await ctx.db.get(p.userId))?.policyAcceptedVersion);
      const cases = await ctx.db
        .query("cases")
        .withIndex("by_user_and_deleted", (q) => q.eq("userId", p.userId).eq("deletedAt", undefined))
        .take(CASES_CAP - out.length);
      const filled = await filledByReading(ctx, p.userId);
      for (const c of cases) {
        // The onboarding sample isn't anyone's case, and a duplicate would count one case twice. A family case
        // never counts in an employment figure, and an asylum, TPS or DACA case in no public figure at all (the Privacy
        // Policy, PERSONAL_ONLY_BASES).
        if (c.isSample || c.duplicateOf !== undefined || isFamilyBased(c) || PERSONAL_ONLY_BASES.has(caseBasisOf(c))) continue;
        const perm = needsLaborCertification(c);
        const i140 = !c.ebCategory || i140CategoryFor(c.ebCategory) !== undefined;
        const row: typeof caseFigureRowV.type = {
          id: c._id,
          updatedAt: c.updatedAt,
          ...(perm
            ? {
                pwdFilingDate: c.pwdFilingDate,
                pwdDeterminationDate: c.pwdDeterminationDate,
                eta9089FilingDate: c.eta9089FilingDate,
                eta9089AuditDate: c.eta9089AuditDate,
                eta9089CertificationDate: c.eta9089CertificationDate,
                eta9089DenialDate: c.eta9089DenialDate,
              }
            : {}),
          ...(i140
            ? {
                i140FilingDate: c.i140FilingDate,
                i140ApprovalDate: c.i140ApprovalDate,
                i140DenialDate: c.i140DenialDate,
                // EB-1A, EB-1B and EB-1C apart: the merge holds back a kind with too few cases (i140_figures).
                i140Category: c.ebCategory?.startsWith("EB-1") ? c.ebCategory : c.i140Category,
                i140PremiumProcessing: c.i140PremiumProcessing,
              }
            : {}),
          ...(later ? laterDates(c) : {}),
        };
        const read = filled.get(c._id);
        out.push(read ? (Object.fromEntries(Object.entries(row).filter(([field]) => !read.has(field))) as typeof row) : row);
      }
      if (out.length >= CASES_CAP) break;
    }
    return out;
  },
});
