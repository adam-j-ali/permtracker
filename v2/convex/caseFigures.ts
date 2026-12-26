import { normaliseRecordCaseNumber } from "../src/lib/flagCaseNumber";
import { normaliseReceipt } from "../src/lib/uscis/receipt";
import type { Doc, Id } from "./_generated/dataModel";
import { internalQuery, type QueryCtx } from "./_generated/server";
import { v } from "convex/values";
import { countsLaterDates, laterDates } from "./lib/countedCaseDates";
import { OFFICE_OUTCOMES, type OfficeOutcome } from "./lib/caseOutcomes";
import { countedFacts, countsFacts, countsPermReviews, earlierDatesCount, factsOpen } from "./lib/countedFacts";
import { caseBasisOf, i140CategoryFor, isFamilyBased, needsLaborCertification, PERSONAL_ONLY_BASES } from "./lib/perm/greenCard";

/**
 * The dates on the saved cases of accounts that chose to count them in the public figures (Settings, "Count my cases
 * in the public figures": userProfiles.countCaseDates), for the hourly merge of reported cases
 * (scripts/build_reported_cases.py --from-convex, through GET /reported-export behind the server's secret).
 *
 * An account that agreed to the policy naming every counted fact sends those, for every kind of case (`facts`,
 * lib/countedFacts.ts); the merge keeps a family case out of every employment figure. The rest of this file is the older
 * rule, for accounts from before that text went live: dates, the I-140's category and premium processing only, and
 * employment-based cases only. Either way never a name, an employer, a job, a case number, a note or the account. The
 * merge counts them in the figures and lists none of them, and each case counts once however many an account holds.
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

/**
 * The numbers that name one case at DOL or USCIS, read here to count it once and never sent on: a PERM number and USCIS
 * receipts. The DOL case number box is free text, so an office's own "12" names nothing, and one LCA or wage request can
 * cover several workers: a wage request's number stands in only while the case has no other. A spouse's or child's case
 * is named by its own I-485 alone: the petition is the main applicant's.
 */
function numbersOf(c: Doc<"cases">): string[] {
  const receipts = (c.derivative ? [c.i485ReceiptNumber] : [c.i140ReceiptNumber, c.i130ReceiptNumber, c.i485ReceiptNumber])
    .flatMap((n) => (n ? normaliseReceipt(n) ?? [] : []));
  if (c.derivative) return receipts;
  const dol = [c.eta9089CaseNumber, c.caseNumber, c.pwdCaseNumber].flatMap((n) => (n ? normaliseRecordCaseNumber(n) ?? [] : []));
  const own = [...dol.filter((n) => n.program === "perm").map((n) => n.caseNumber), ...receipts];
  return own.length ? own : dol.filter((n) => n.program === "pwd").map((n) => n.caseNumber);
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
  // Every counted fact, for an account that agreed to the policy naming them (lib/countedFacts.ts); then nothing above.
  facts: v.optional(v.record(v.string(), v.any())),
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
    const held = new Map<string, number>();
    for (const p of profiles) {
      if (p.deletedAt !== undefined) continue;
      const user = await ctx.db.get(p.userId);
      const facts = countsFacts({ user, profile: p });
      if (factsOpen() && !facts && !earlierDatesCount()) continue;
      const later = countsLaterDates(user?.policyAcceptedVersion);
      const cases = await ctx.db
        .query("cases")
        .withIndex("by_user_and_deleted", (q) => q.eq("userId", p.userId).eq("deletedAt", undefined))
        .take(CASES_CAP - out.length);
      if (facts) {
        const reviews = countsPermReviews({ user, profile: p });
        for (const c of cases) {
          // The sample isn't anyone's case, and a duplicate would count one case twice.
          const counted = c.isSample || c.duplicateOf !== undefined ? null : countedFacts(c, reviews);
          if (!counted) continue;
          const row = { id: c._id, updatedAt: c.updatedAt, facts: counted };
          // One case kept by two accounts, a firm's and its client's, counts once: the copy holding more of it.
          const numbers = numbersOf(c);
          const at = numbers.map((n) => held.get(n)).find((i) => i !== undefined);
          if (at === undefined) out.push(row);
          else if (Object.keys(counted).length > Object.keys(out[at]!.facts ?? {}).length) out[at] = row;
          for (const n of numbers) held.set(n, at ?? out.length - 1);
        }
        if (out.length >= CASES_CAP) break;
        continue;
      }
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
        // The same rule as above: a copy another account already handed over isn't counted again.
        const numbers = numbersOf(c);
        if (numbers.some((n) => held.has(n))) continue;
        for (const n of numbers) held.set(n, out.length);
        const read = filled.get(c._id);
        out.push(read ? (Object.fromEntries(Object.entries(row).filter(([field]) => !read.has(field))) as typeof row) : row);
      }
      if (out.length >= CASES_CAP) break;
    }
    return out;
  },
});

/** One counted asylum case's days at the asylum office, in the shape the asylum totals read (lib/asylumTimeline.ts). */
export interface CountedAsylumCase {
  i589FiledOn?: string;
  asylumBiometricsOn?: string;
  asylumInterviewOn?: string;
  asylumDecidedOn?: string;
  asylumOutcome?: OfficeOutcome;
  asylumOffice?: string;
  /** Who counts as one person in the totals: the account, never sent on. */
  ipHash: string;
}

/**
 * The saved asylum cases of accounts whose facts count, for the asylum totals alone (communityTimelines.exportAsylum). A
 * judge's decision is never read: only the asylum office's own days, office and outcome.
 */
export async function countedAsylumCases(ctx: QueryCtx): Promise<CountedAsylumCase[]> {
  if (!factsOpen()) return [];
  const profiles = await ctx.db
    .query("userProfiles")
    .withIndex("by_count_case_dates", (q) => q.eq("countCaseDates", true))
    .take(PROFILES_CAP);
  const out: CountedAsylumCase[] = [];
  for (const p of profiles) {
    if (p.deletedAt !== undefined || !countsFacts({ user: await ctx.db.get(p.userId), profile: p })) continue;
    const cases = await ctx.db
      .query("cases")
      .withIndex("by_user_and_deleted", (q) => q.eq("userId", p.userId).eq("deletedAt", undefined))
      .take(CASES_CAP);
    for (const c of cases) {
      if (c.isSample || c.duplicateOf !== undefined || caseBasisOf(c) !== "asylum") continue;
      const outcome = OFFICE_OUTCOMES.find((o) => o.value === c.asylumOfficeOutcome)?.value;
      const day = (v: string | undefined) => v || undefined;
      out.push({
        i589FiledOn: day(c.i589FilingDate),
        asylumBiometricsOn: day(c.asylumBiometricsDate),
        asylumInterviewOn: day(c.asylumInterviewDate),
        asylumDecidedOn: day(c.asylumDecisionDate),
        asylumOutcome: outcome,
        asylumOffice: day(c.asylumOffice),
        ipHash: `account:${p.userId}`,
      });
    }
  }
  return out;
}
