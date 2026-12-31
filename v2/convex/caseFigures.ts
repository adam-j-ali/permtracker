import { normaliseRecordCaseNumber } from "../src/lib/flagCaseNumber";
import type { Doc, Id } from "./_generated/dataModel";
import { internalQuery, type QueryCtx } from "./_generated/server";
import { v } from "convex/values";
import { countsLaterDates, laterDates } from "./lib/countedCaseDates";
import { ASYLUM_FIELDS, savedAsylumOnce, type AsylumFactMarks, type AsylumFacts, type AsylumSource, type SavedAsylum } from "./lib/asylumTimeline";
import { personKey } from "./lib/caseLabel";
import { OFFICE_OUTCOMES } from "./lib/caseOutcomes";
import { asylumReceiptOf, receiptsOfCase, type CaseReceiptField } from "./lib/caseReceipts";
import { ipHash } from "./lib/ipHash";
import { updateDays } from "./lib/uscisAccountReads";
import { countedFacts, countsAccountUpdates, countsFacts, countsPermReviews, earlierDatesCount, factsOpen } from "./lib/countedFacts";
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

/** The main applicant's own filings: a spouse's or child's case may carry their numbers and is still another person's. */
const MAIN_APPLICANTS: ReadonlySet<CaseReceiptField> = new Set<CaseReceiptField>(["i130ReceiptNumber", "i140ReceiptNumber", "i485jReceiptNumber"]);

/** Whether a receipt can sit on several people's cases: an H-2 petition's workers, a family on one I-539 (its own case apart). */
const namesSeveral = (c: Doc<"cases">, field: CaseReceiptField): boolean =>
  field === "h2ReceiptNumber" || (field === "i539ReceiptNumber" && !c.h4StatusOnly);

/** The receipts that are this case's alone: never one several people's cases share, nor the main applicant's on a derivative's. */
const ownReceipts = (c: Doc<"cases">) => receiptsOfCase(c).filter(({ field }) => !namesSeveral(c, field) && !(c.derivative && MAIN_APPLICANTS.has(field)));

/**
 * The numbers that name one case at DOL or USCIS, read here to count it once and never sent on: a PERM number and every full
 * USCIS receipt of its own (a masked one could be anybody's). The DOL case number box is free text, so an office's own "12"
 * names nothing, and one LCA or wage request can cover several workers: a wage request's number stands in only while the
 * case has no other. A spouse's or child's case is named by its own filings alone.
 */
function numbersOf(c: Doc<"cases">): string[] {
  const receipts = ownReceipts(c).map((r) => r.receipt);
  if (c.derivative) return receipts;
  const claim = asylumReceiptOf(c);
  const dol = [c.eta9089CaseNumber, c.caseNumber, c.pwdCaseNumber].flatMap((n) => (n ? normaliseRecordCaseNumber(n) ?? [] : []));
  const own = [...dol.filter((n) => n.program === "perm").map((n) => n.caseNumber), ...receipts, ...(claim ? [claim] : [])];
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
  // The updates of the case's own receipts, for an account that agreed to those too (countsAccountUpdates).
  updates: v.optional(v.array(v.object({ on: v.string(), form: v.string(), code: v.optional(v.string()) }))),
});

type CaseFigureRow = typeof caseFigureRowV.type;

/** One account's copy of a case: the numbers naming it, and the row it would send. */
interface CaseCopy {
  numbers: string[];
  row: CaseFigureRow;
}

type CountedUpdate = NonNullable<CaseFigureRow["updates"]>[number];

/** What the account holds of its USCIS receipts' updates, by receipt. */
async function updatesByReceipt(ctx: QueryCtx, userId: Id<"users">): Promise<Map<string, Doc<"uscisAccountReads">>> {
  const reads = await ctx.db.query("uscisAccountReads").withIndex("by_user", (q) => q.eq("userId", userId)).take(READS_CAP);
  return new Map(reads.map((r) => [r.receipt, r]));
}

/** The updates on the filings that are this case's own: each one's day, form and code. An asylum case's never count. */
function updatesOf(c: Doc<"cases">, reads: ReadonlyMap<string, Doc<"uscisAccountReads">>): CountedUpdate[] {
  if (caseBasisOf(c) === "asylum") return [];
  return ownReceipts(c).flatMap(({ receipt, form }) => {
    const read = reads.get(receipt);
    return read ? updateDays(read).map((u) => ({ on: u.on, form: read.form ?? form, ...(u.code ? { code: u.code } : {}) })) : [];
  });
}

/** The updates every copy of one case holds, each once. */
function updatesTogether(rows: readonly CaseFigureRow[]): Pick<CaseFigureRow, "updates"> {
  const each = new Map(rows.flatMap((r) => r.updates ?? []).map((u) => [`${u.on}|${u.form}|${u.code ?? ""}`, u]));
  return each.size > 0 ? { updates: [...each.values()] } : {};
}

const factsHeld = ({ row }: CaseCopy) => Object.keys(row.facts ?? {}).length;

/** Each case once, however many accounts keep it, a firm's and its client's: the copy holding most of it, the first of equals. */
function eachCaseOnce(copies: readonly CaseCopy[]): CaseFigureRow[] {
  const caseOf = new Map<string, CaseCopy>();
  const cases = new Set<CaseCopy>();
  for (const copy of copies) {
    // One copy can hold both of the numbers two others go by, and then all three are one case.
    const same = [...new Set(copy.numbers.flatMap((n) => caseOf.get(n) ?? []))];
    const fullest = [...same, copy].reduce((a, b) => (factsHeld(b) > factsHeld(a) ? b : a));
    const joined = {
      numbers: [...same, copy].flatMap((c) => c.numbers),
      row: { ...fullest.row, ...updatesTogether([...same, copy].map((c) => c.row)) },
    };
    for (const c of same) cases.delete(c);
    for (const n of joined.numbers) caseOf.set(n, joined);
    cases.add(joined);
  }
  return [...cases].map((c) => c.row);
}

export const exportForMerge = internalQuery({
  args: {},
  returns: v.array(caseFigureRowV),
  handler: async (ctx) => {
    const profiles = await ctx.db
      .query("userProfiles")
      .withIndex("by_count_case_dates", (q) => q.eq("countCaseDates", true))
      .take(PROFILES_CAP);
    const copies: CaseCopy[] = [];
    for (const p of profiles) {
      if (p.deletedAt !== undefined) continue;
      const user = await ctx.db.get(p.userId);
      const facts = countsFacts({ user, profile: p });
      if (factsOpen() && !facts && !earlierDatesCount()) continue;
      const later = countsLaterDates(user?.policyAcceptedVersion);
      const cases = await ctx.db
        .query("cases")
        .withIndex("by_user_and_deleted", (q) => q.eq("userId", p.userId).eq("deletedAt", undefined))
        .take(CASES_CAP - copies.length);
      if (facts) {
        const reviews = countsPermReviews({ user, profile: p });
        const reads = countsAccountUpdates({ user, profile: p }) ? await updatesByReceipt(ctx, p.userId) : null;
        for (const c of cases) {
          // The sample isn't anyone's case, and a duplicate would count one case twice.
          const counted = c.isSample || c.duplicateOf !== undefined ? null : countedFacts(c, reviews);
          if (!counted) continue;
          const updates = reads ? updatesOf(c, reads) : [];
          copies.push({ numbers: numbersOf(c), row: { id: c._id, updatedAt: c.updatedAt, facts: counted, ...(updates.length > 0 ? { updates } : {}) } });
        }
        if (copies.length >= CASES_CAP) break;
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
        const row: CaseFigureRow = {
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
        copies.push({ numbers: numbersOf(c), row: read ? (Object.fromEntries(Object.entries(row).filter(([field]) => !read.has(field))) as CaseFigureRow) : row });
      }
      if (copies.length >= CASES_CAP) break;
    }
    return eachCaseOnce(copies);
  },
});

/** Characters of a mark kept: 64 bits, so no two of any number of cases we could hold are alike by chance. */
const MARK_LENGTH = 16;

/**
 * What stands for each fact one telling of an asylum case gives, a saved case's or a shared timeline's: a keyed one-way
 * hash of the telling, the fact's name and its value. The build sees that a fact a published figure used has gone or
 * changed (scripts/lib_reported_summary.py asylum_view) and learns nothing else. A fact added later has a mark of its
 * own, so it takes nothing down.
 */
export async function asylumFactMarks(told: string, facts: AsylumFacts): Promise<AsylumFactMarks> {
  const marks = ASYLUM_FIELDS.filter((f) => facts[f]).map(
    async (f) => [f, (await ipHash("asylum-total", JSON.stringify([told, f, facts[f]]))).slice(0, MARK_LENGTH)] as const,
  );
  return Object.fromEntries(await Promise.all(marks));
}

/**
 * The saved asylum cases of accounts whose facts count, for the asylum totals alone (communityTimelines.exportAsylum). A
 * judge's decision is never read: only the asylum office's own days, office and outcome. Each case is its own person, or the
 * same one where its account names them the same; a spouse's or child's on the main applicant's I-589 is that claim again.
 */
export async function countedAsylumCases(ctx: QueryCtx): Promise<AsylumSource[]> {
  if (!factsOpen()) return [];
  const profiles = await ctx.db
    .query("userProfiles")
    .withIndex("by_count_case_dates", (q) => q.eq("countCaseDates", true))
    .take(PROFILES_CAP);
  const copies: SavedAsylum[] = [];
  for (const p of profiles) {
    if (p.deletedAt !== undefined || !countsFacts({ user: await ctx.db.get(p.userId), profile: p })) continue;
    const cases = await ctx.db
      .query("cases")
      .withIndex("by_user_and_deleted", (q) => q.eq("userId", p.userId).eq("deletedAt", undefined))
      .take(CASES_CAP);
    for (const c of cases) {
      if (c.isSample || c.duplicateOf !== undefined || c.derivative || caseBasisOf(c) !== "asylum") continue;
      const outcome = OFFICE_OUTCOMES.find((o) => o.value === c.asylumOfficeOutcome)?.value;
      const day = (v: string | undefined) => v || undefined;
      const facts: AsylumFacts = {
        i589FiledOn: day(c.i589FilingDate),
        asylumBiometricsOn: day(c.asylumBiometricsDate),
        asylumInterviewOn: day(c.asylumInterviewDate),
        asylumDecidedOn: day(c.asylumDecisionDate),
        asylumOutcome: outcome,
        asylumOffice: day(c.asylumOffice),
      };
      copies.push({
        ...facts,
        person: `${p.userId}|${personKey(c.beneficiaryIdentifier) ?? c._id}`,
        heldBy: [p.userId],
        factMarks: await asylumFactMarks(c._id, facts),
        receipt: asylumReceiptOf(c) ?? undefined,
      });
    }
  }
  return savedAsylumOnce(copies);
}
