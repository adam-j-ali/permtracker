/**
 * A case saved with a DOL number we hold is filled from our record: the employer, the job title, the filing day of
 * that number's step, and DOL's status. One rule for every way a case is made or given a number (the form, the number
 * box, an import, setup, the extension, the API, a suggestion), because it runs on the server after the save.
 *
 * What was typed always wins: only an empty field is written, and a filing day only when it draws no refusal the case
 * didn't already have (lib/fillGuard.ts). The certification day has its own rule (certificationFromDol.ts), asked once
 * the status is in. A receipt number fills nothing, because our receipt sample holds no filing day.
 *
 * @module convex/caseFillFromRecord
 */
import { v } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalAction, internalMutation, internalQuery, type MutationCtx } from "./_generated/server";
import { isApproval } from "../src/lib/caseStatusVocabulary";
import { dolCarriedFields, type DolCarried, type DolCarriedFields } from "../src/lib/dolCarried";
import { normaliseFlagCaseNumber, statusTableFor, type FlagProgram } from "../src/lib/flagCaseNumber";
import { SEASONAL_FINAL_STATUSES } from "../src/lib/seasonalStatuses";
import { planCaseUpdate } from "./cases";
import { isFinalDolStatus } from "./lib/dolFinal";
import { addsRefusals } from "./lib/fillGuard";
import { placeholders, query, type Statement } from "./lib/publicMirror";
import { dolNumbersOf } from "./lib/recordFill";
import { restage } from "./lib/caseRestage";
import { saveFilled } from "./lib/saveFilled";
import { easternDay } from "./lib/time";

/** Case numbers in one statement. */
const NUMBERS_PER_READ = 200;
/** Cases in one page of the count. */
const COUNT_PAGE = 200;

/** The fields a record can fill, by name; each is one dolCarriedFields gives. */
const DAY_FIELDS = ["eta9089FilingDate", "pwdFilingDate", "lcaFilingDate", "h2ApplicationDate"] as const;
const TEXT_FIELDS = ["employerName", "positionTitle"] as const;

/** Where DOL's own file keeps a program's decided cases, and its status column. LCA's file is another database's. */
const FILES: Record<FlagProgram, { table: string; status: string } | null> = {
  perm: { table: "perm_cases", status: "status" },
  pwd: { table: "pwd_cases", status: "case_status" },
  seasonal: { table: "seasonal_cases", status: "case_status" },
  lca: null,
};

/** A case that has a number to read and a field a record could fill. */
export function wantsFill(c: Doc<"cases">): boolean {
  if (c.deletedAt !== undefined || c.isSample === true) return false;
  if (dolNumbersOf(c).length === 0) return false;
  return [...TEXT_FIELDS, ...DAY_FIELDS].some((f) => !c[f]) || !c.liveStatus;
}

const str = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim() : undefined);

/** A record from a row of DOL's live table or its file. */
function fromRow(caseNumber: string, row: Record<string, unknown>, filed: string, status: string): DolCarried {
  const day = str(row[filed])?.slice(0, 10);
  const out: DolCarried = { caseNumber };
  const employer = str(row.employer_name);
  const title = str(row.job_title);
  const outcome = str(row[status])?.toUpperCase();
  if (employer) out.employer = employer;
  if (title) out.title = title;
  if (day) out.filed = day;
  if (outcome) out.outcome = outcome;
  return out;
}

/** One SELECT per table for these numbers, a few hundred at a time. */
function statementsFor(table: string, cols: string, numbers: string[]): Statement[] {
  const out: Statement[] = [];
  for (let i = 0; i < numbers.length; i += NUMBERS_PER_READ) {
    const part = numbers.slice(i, i + NUMBERS_PER_READ);
    const marks = placeholders(part.length);
    if (marks) out.push({ sql: `SELECT ${cols} FROM ${table} WHERE case_number IN (${marks})`, args: part });
  }
  return out;
}

/**
 * Our record for each number: DOL's live status table, else its file. A number we don't hold is absent; a failed read
 * throws, so nothing is filled from half an answer.
 */
export async function recordsFor(numbers: string[]): Promise<Map<string, DolCarried>> {
  const byProgram = new Map<FlagProgram, string[]>();
  for (const n of new Set(numbers)) {
    const ref = normaliseFlagCaseNumber(n);
    if (ref) byProgram.set(ref.program, [...(byProgram.get(ref.program) ?? []), ref.caseNumber]);
  }
  const records = new Map<string, DolCarried>();
  for (const [program, list] of byProgram) {
    const live = statementsFor(statusTableFor(program), "case_number, filing_date, current_status, employer_name, job_title", list);
    for (const row of (await query(live)).flat()) {
      const n = str(row.case_number);
      if (n) records.set(n, fromRow(n, row, "filing_date", "current_status"));
    }
    const file = FILES[program];
    const rest = list.filter((n) => !records.has(n));
    if (!file || rest.length === 0) continue;
    const old = statementsFor(file.table, `case_number, received_date, ${file.status}, employer_name, job_title`, rest);
    for (const row of (await query(old)).flat()) {
      const n = str(row.case_number);
      if (n) records.set(n, fromRow(n, row, "received_date", file.status));
    }
  }
  return records;
}

/** What the records would write on this case: empty fields only. */
export function fillFor(c: Doc<"cases">, records: Map<string, DolCarried>): { texts: DolCarriedFields; days: DolCarriedFields; status?: string } {
  const texts: Record<string, string> = {};
  const days: Record<string, string> = {};
  for (const n of dolNumbersOf(c)) {
    const record = records.get(n);
    if (!record) continue;
    const fields = dolCarriedFields(record);
    for (const f of TEXT_FIELDS) if (!c[f] && !texts[f] && fields[f]) texts[f] = fields[f];
    for (const f of DAY_FIELDS) if (!c[f] && !days[f] && fields[f]) days[f] = fields[f];
  }
  // The status is the watched number's alone (the DOL case number box).
  const watched = normaliseFlagCaseNumber(c.caseNumber ?? "")?.caseNumber;
  const status = !c.liveStatus && watched ? records.get(watched)?.outcome : undefined;
  return { texts, days, ...(status ? { status } : {}) };
}

async function write(ctx: MutationCtx, c: Doc<"cases">, fill: ReturnType<typeof fillFor>): Promise<boolean> {
  const patch: Record<string, unknown> = { ...fill.texts };
  if (fill.status) {
    patch.liveStatus = fill.status;
    if (isFinalDolStatus(fill.status) || (c.h2CaseNumber && SEASONAL_FINAL_STATUSES.has(fill.status))) patch.liveStatusIsFinal = true;
  }
  let datesChanged = false;
  if (Object.keys(fill.days).length > 0 && !addsRefusals(c, { ...fill.days }, easternDay())) {
    const plan = planCaseUpdate(c, { id: c._id, ...fill.days });
    Object.assign(patch, fill.days, plan.isOverridden ? {} : { caseStatus: plan.autoStatus.caseStatus, progressStatus: plan.autoStatus.progressStatus });
    datesChanged = true;
  }
  if (Object.keys(patch).length === 0) return false;
  await saveFilled(ctx, c, patch as Partial<Doc<"cases">>, { datesChanged, source: "caseFillFromRecord.calendar" });
  // DOL's status can move the stage by itself: a certified case is at the I-140, its day known or not.
  if (fill.status) await restage(ctx, c._id);
  // A case DOL has certified takes its certification day now, with the I-140's last day, before the next sweep would.
  if (fill.status && isApproval(fill.status)) {
    await ctx.scheduler.runAfter(0, internal.certificationFromDol.fillCaseFromDol, { caseId: c._id });
  }
  return true;
}

/** The DOL numbers of those cases that want a fill. */
export const asks = internalQuery({
  args: { caseIds: v.array(v.id("cases")) },
  returns: v.array(v.object({ caseId: v.id("cases"), numbers: v.array(v.string()) })),
  handler: async (ctx, { caseIds }) => {
    const out: { caseId: Id<"cases">; numbers: string[] }[] = [];
    for (const id of caseIds) {
      const c = await ctx.db.get(id);
      if (c && wantsFill(c)) out.push({ caseId: id, numbers: dolNumbersOf(c) });
    }
    return out;
  },
});

/** Fills one case from records already read, checked again against the case as it is now. */
export const apply = internalMutation({
  args: {
    caseId: v.id("cases"),
    records: v.array(
      v.object({
        caseNumber: v.string(),
        employer: v.optional(v.string()),
        title: v.optional(v.string()),
        filed: v.optional(v.string()),
        outcome: v.optional(v.string()),
      }),
    ),
  },
  returns: v.boolean(),
  handler: async (ctx, { caseId, records }) => {
    const c = await ctx.db.get(caseId);
    if (!c || !wantsFill(c)) return false;
    return write(ctx, c, fillFor(c, new Map(records.map((r) => [r.caseNumber, r]))));
  },
});

export const fill = internalAction({
  args: { caseIds: v.array(v.id("cases")) },
  returns: v.number(),
  handler: async (ctx, { caseIds }): Promise<number> => {
    const wanted: { caseId: Id<"cases">; numbers: string[] }[] = await ctx.runQuery(internal.caseFillFromRecord.asks, { caseIds });
    if (wanted.length === 0) return 0;
    const records = await recordsFor(wanted.flatMap((w) => w.numbers));
    let filled = 0;
    for (const w of wanted) {
      const mine = w.numbers.flatMap((n) => records.get(n) ?? []);
      if (mine.length === 0) continue;
      if (await ctx.runMutation(internal.caseFillFromRecord.apply, { caseId: w.caseId, records: mine })) filled += 1;
    }
    return filled;
  },
});

/** One page of saved cases that want a fill, for the count below. */
export const savedPage = internalQuery({
  args: { cursor: v.union(v.string(), v.null()) },
  handler: async (ctx, { cursor }) => {
    const page = await ctx.db.query("cases").paginate({ numItems: COUNT_PAGE, cursor });
    return { cases: page.page.filter(wantsFill), cursor: page.continueCursor, isDone: page.isDone, read: page.page.length };
  },
});

/**
 * A dry run over the cases already saved: how many our record could fill, and which fields. It reads and counts, and
 * writes nothing. Run by hand: `npx convex run --prod caseFillFromRecord:countFillable`.
 */
export const countFillable = internalAction({
  args: {},
  returns: v.object({ cases: v.number(), withNumberAndGap: v.number(), fillable: v.number(), fields: v.record(v.string(), v.number()) }),
  handler: async (ctx) => {
    const out = { cases: 0, withNumberAndGap: 0, fillable: 0, fields: {} as Record<string, number> };
    let cursor: string | null = null;
    for (;;) {
      const page: { cases: Doc<"cases">[]; cursor: string; isDone: boolean; read: number } = await ctx.runQuery(internal.caseFillFromRecord.savedPage, { cursor });
      out.cases += page.read;
      out.withNumberAndGap += page.cases.length;
      const records = await recordsFor(page.cases.flatMap(dolNumbersOf));
      for (const c of page.cases) {
        const fill = fillFor(c, records);
        const names = [...Object.keys(fill.texts), ...Object.keys(fill.days), ...(fill.status ? ["liveStatus"] : [])];
        if (names.length === 0) continue;
        out.fillable += 1;
        for (const name of names) out.fields[name] = (out.fields[name] ?? 0) + 1;
      }
      if (page.isDone) return out;
      cursor = page.cursor;
    }
  },
});
