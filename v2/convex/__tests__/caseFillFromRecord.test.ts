/**
 * A case saved with a DOL number we hold takes the employer, job, filing day and status from our record, in every empty
 * field and no other (convex/caseFillFromRecord.ts). The dry run over saved cases writes nothing.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mirror = vi.hoisted(() => ({
  live: [] as Record<string, unknown>[],
  file: [] as Record<string, unknown>[],
  asked: [] as string[],
}));

vi.mock("../lib/publicMirror", async (original) => ({
  ...(await original<typeof import("../lib/publicMirror")>()),
  mirrorConfigured: () => true,
  query: async (statements: { sql: string; args: string[] }[]) =>
    statements.map(({ sql, args }) => {
      mirror.asked.push(sql);
      const rows = /_status\b/.test(sql) ? mirror.live : mirror.file;
      return rows.filter((r) => args.includes(String(r.case_number)));
    }),
}));

import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { createAuthenticatedContext, createTestContext } from "../../test-utils/convex";
import { dolNumbersOf } from "../lib/recordFill";

const PERM = "G-100-26001-000001";

beforeEach(() => {
  vi.useFakeTimers();
  mirror.live = [{ case_number: PERM, filing_date: "2026-03-02", current_status: "ANALYST REVIEW", employer_name: "Acme Inc.", job_title: "Engineer" }];
  mirror.file = [];
  mirror.asked = [];
});
afterEach(() => {
  vi.useRealTimers();
});

async function account() {
  const t = createTestContext();
  const user = await createAuthenticatedContext(t, "filler");
  return { t, user };
}

const settle = (t: ReturnType<typeof createTestContext>) => t.finishAllScheduledFunctions(vi.runAllTimers);
const stored = (t: ReturnType<typeof createTestContext>, id: Id<"cases">) => t.run((ctx) => ctx.db.get(id));

describe("filling a case from our record", () => {
  it("fills the empty fields of a case saved with a number alone", async () => {
    const { t, user } = await account();
    const id = await user.mutation(api.cases.create, { caseNumber: PERM, caseStatus: "pwd", progressStatus: "working" });
    await settle(t);
    expect(await stored(t, id)).toMatchObject({
      employerName: "Acme Inc.",
      positionTitle: "Engineer",
      liveStatus: "ANALYST REVIEW",
    });
  });

  it("fills the filing day of the step whose box holds the number", async () => {
    const { t, user } = await account();
    const id = await user.mutation(api.cases.create, { eta9089CaseNumber: PERM, caseStatus: "eta9089", progressStatus: "working" });
    await settle(t);
    expect((await stored(t, id))?.eta9089FilingDate).toBe("2026-03-02");
  });

  it("never writes over what was typed", async () => {
    const { t, user } = await account();
    const id = await user.mutation(api.cases.create, {
      caseNumber: PERM,
      employerName: "Typed LLC",
      positionTitle: "Typed title",
      caseStatus: "pwd",
      progressStatus: "working",
    });
    await settle(t);
    expect(await stored(t, id)).toMatchObject({ employerName: "Typed LLC", positionTitle: "Typed title" });
  });

  it("fills after a number is added by an edit, and leaves a case whose number we don't hold", async () => {
    const { t, user } = await account();
    const id = await user.mutation(api.cases.create, { caseStatus: "pwd", progressStatus: "working" });
    const other = await user.mutation(api.cases.create, { caseNumber: "G-100-26001-000009", caseStatus: "pwd", progressStatus: "working" });
    await settle(t);
    await user.mutation(api.cases.update, { id, caseNumber: PERM });
    await settle(t);
    expect((await stored(t, id))?.employerName).toBe("Acme Inc.");
    expect((await stored(t, other))?.employerName).toBe("");
  });

  it("fills an imported case too", async () => {
    const { t, user } = await account();
    await user.mutation(api.cases.importCases, { cases: [{ caseNumber: PERM, caseStatus: "pwd", progressStatus: "working", employerName: "", beneficiaryIdentifier: "" }] });
    await settle(t);
    const [row] = await t.run((ctx) => ctx.db.query("cases").collect());
    expect(row?.employerName).toBe("Acme Inc.");
  });

  it("reads DOL's file for a case the live table no longer holds", async () => {
    mirror.live = [];
    mirror.file = [{ case_number: PERM, received_date: "2025-01-05", status: "certified", employer_name: "Old Co", job_title: "Analyst" }];
    const { t, user } = await account();
    const id = await user.mutation(api.cases.create, { caseNumber: PERM, caseStatus: "pwd", progressStatus: "working" });
    await settle(t);
    expect(await stored(t, id)).toMatchObject({ employerName: "Old Co", positionTitle: "Analyst" });
  });

  it("gives a certified case its certification day and the I-140's last day in the same minute", async () => {
    mirror.live = [{ case_number: PERM, filing_date: "2025-01-05", current_status: "CERTIFIED", employer_name: "Acme Inc.", job_title: "Engineer" }];
    mirror.file = [{ case_number: PERM, decision_date: "2026-08-24" }];
    const { t, user } = await account();
    const id = await user.mutation(api.cases.create, { caseNumber: PERM, caseStatus: "pwd", progressStatus: "working" });
    await settle(t);
    // Certified August 24, 2026: its last valid day is 179 days on.
    expect(await stored(t, id)).toMatchObject({ eta9089CertificationDate: "2026-08-24", eta9089ExpirationDate: "2027-02-19", eta9089CertificationFrom: "dol" });
  });

  it("counts what it would fill on saved cases, and changes none", async () => {
    const { t, user } = await account();
    const id = await user.mutation(api.cases.create, { caseNumber: PERM, caseStatus: "pwd", progressStatus: "working" });
    const before = await stored(t, id);
    const counted = await t.action(internal.caseFillFromRecord.countFillable, {});
    expect(counted).toMatchObject({ cases: 1, fillable: 1, fields: { employerName: 1, positionTitle: 1, liveStatus: 1 } });
    expect(await stored(t, id)).toEqual(before);
  });

  it("reads each of a case's DOL numbers once", () => {
    expect(dolNumbersOf({ caseNumber: PERM, eta9089CaseNumber: PERM, pwdCaseNumber: "P-100-26001-000002" })).toEqual([PERM, "P-100-26001-000002"]);
  });
});
