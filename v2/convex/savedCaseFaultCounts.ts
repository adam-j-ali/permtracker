/**
 * How many saved cases two fixed faults (Dec 22 2026) may have left wrong. Counts only: no name, number, id or date
 * leaves it, and it writes nothing. Run by hand: `npx convex run savedCaseFaultCounts:count '{}'`.
 *
 * THE LCA'S CERTIFIED DAY. Filling a case from DOL's record took a withdrawn LCA's withdrawal day as the day it was
 * certified, from Dec 9 2026 (now src/lib/dolCarried.ts). DOL's days for LCAs are in a database Convex can't read, so this counts the cases
 * that could hold one, by the status DOL gives the case's own LCA, and can't say which days are the wrong ones.
 *
 * THE PREVAILING WAGE. A spreadsheet's "Offered wage" column filled it (src/lib/import/csvImport.ts) from the day CSV
 * import shipped. An imported case isn't marked as one, so these counts take in cases typed by hand too.
 */
import { v } from "convex/values";

import { normaliseFlagCaseNumber } from "../src/lib/flagCaseNumber";
import { internalQuery } from "./_generated/server";
import { daysBetween } from "./lib/time";
import { watchedNumberOf } from "./lib/watchedNumber";

/** Midnight UTC on Nov 9 2026, the day CSV import was written: no case before it can hold the misplaced wage. */
export const CSV_IMPORT_FROM = Date.UTC(2026, 10, 9);
/** An LCA's certification takes DOL about seven days, so a certified day later than this after filing is odd. */
const LATE_DAYS = 14;
const READ_CHECK_EVERY = 25;
const READ_RESERVE_BYTES = 4 * 1024 * 1024;
const READ_MAX = 8_000;

const n = v.number();

export const count = internalQuery({
  /** `wagesAfter`: where the last run stopped (`nextWagesAfter`), when it answered one. The LCA counts are whole each time. */
  args: { wagesAfter: v.optional(v.number()) },
  returns: v.object({
    lca: v.object({
      /** Live cases holding both an LCA number and a certified day. */
      withCertifiedDay: n,
      /** Of those, DOL now calls the LCA certified and withdrawn: the most that DOL's status shows could be wrong. */
      nowWithdrawnUpperBound: n,
      /** Of those withdrawn, the day is over 14 days after filing: likely the withdrawal's. */
      nowWithdrawnAndLateDay: n,
      /** The case holds no DOL status for its LCA (not watched, or it watches another number), so it can't be told. */
      statusUnknown: n,
      statusUnknownAndLateDay: n,
      capped: v.boolean(),
    }),
    wage: v.object({
      /** Cases since CSV import with a prevailing wage and neither a wage request number nor a determination date. */
      noWageRequestRecordUpperBound: n,
      /** Of those, the ones whose note says a CSV brought them. A CSV with no notes column leaves no such mark. */
      noWageRequestRecordMarkedCsv: n,
      /** With a wage and one of the two: a sheet holding both columns lands here, so the bound above leaves it out. */
      withWageRequestRecord: n,
      withWageRequestRecordMarkedCsv: n,
      /** Null when every case was read; otherwise run again with it as `wagesAfter` and add the wage counts. */
      nextWagesAfter: v.union(v.null(), n),
    }),
  }),
  handler: async (ctx, args) => {
    let read = 0;
    const full = async () => {
      read += 1;
      if (read >= READ_MAX) return true;
      return read % READ_CHECK_EVERY === 0 && (await ctx.meta.getTransactionMetrics()).bytesRead.remaining < READ_RESERVE_BYTES;
    };

    const lca = { withCertifiedDay: 0, nowWithdrawnUpperBound: 0, nowWithdrawnAndLateDay: 0, statusUnknown: 0, statusUnknownAndLateDay: 0, capped: false };
    for await (const c of ctx.db
      .query("cases")
      .withIndex("by_deletedAt_lcaCaseNumber", (q) => q.eq("deletedAt", undefined).gte("lcaCaseNumber", ""))) {
      if (await full()) {
        lca.capped = true;
        break;
      }
      if (c.isSample === true || !c.lcaCaseNumber || !c.lcaCertificationDate) continue;
      lca.withCertifiedDay += 1;
      const late = !!c.lcaFilingDate && daysBetween(c.lcaFilingDate, c.lcaCertificationDate) > LATE_DAYS;
      const own = normaliseFlagCaseNumber(c.lcaCaseNumber)?.caseNumber;
      if (!c.liveStatus || !own || watchedNumberOf(c) !== own) {
        lca.statusUnknown += 1;
        if (late) lca.statusUnknownAndLateDay += 1;
      } else if (/CERTIFIED.*WITHDRAWN/i.test(c.liveStatus)) {
        lca.nowWithdrawnUpperBound += 1;
        if (late) lca.nowWithdrawnAndLateDay += 1;
      }
    }

    const wage = { noWageRequestRecordUpperBound: 0, noWageRequestRecordMarkedCsv: 0, withWageRequestRecord: 0, withWageRequestRecordMarkedCsv: 0, nextWagesAfter: null as number | null };
    let last = args.wagesAfter ?? CSV_IMPORT_FROM - 1;
    for await (const c of ctx.db.query("cases").withIndex("by_creation_time", (q) => q.gt("_creationTime", last))) {
      if (await full()) {
        wage.nextWagesAfter = last;
        break;
      }
      last = c._creationTime;
      if (c.deletedAt !== undefined || c.isSample === true || c.pwdWageAmount === undefined) continue;
      const csv = (c.notes ?? []).some((x) => x.id.startsWith("imported-note-"));
      if (c.pwdCaseNumber || c.pwdDeterminationDate) {
        wage.withWageRequestRecord += 1;
        if (csv) wage.withWageRequestRecordMarkedCsv += 1;
      } else {
        wage.noWageRequestRecordUpperBound += 1;
        if (csv) wage.noWageRequestRecordMarkedCsv += 1;
      }
    }
    return { lca, wage };
  },
});
