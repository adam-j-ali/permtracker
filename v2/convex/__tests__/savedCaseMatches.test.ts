import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Id } from "../_generated/dataModel";

/**
 * The PERM that may follow a saved case's wage request (convex/savedCaseMatches.ts): told in the app on both sides,
 * once, never by email, never about a PERM the account already holds, and never while the watch is off.
 */

const query = vi.fn();
vi.mock("../lib/publicMirror", () => ({ one: vi.fn(), query, rows: vi.fn(), placeholders: (n: number) => (n > 0 ? new Array(n).fill("?").join(",") : null) }));

const { createTestContext } = await import("../../test-utils/convex");
const { internal } = await import("../_generated/api");

type T = ReturnType<typeof createTestContext>;
const WAGE = "P-100-26118-846661";
const PERM = "G-100-26286-296040";
const ISSUED_AT = Date.parse("2026-09-02T18:30:00Z");

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse("2026-12-07T17:00:00Z"), toFake: ["Date"] });
  query.mockImplementation(async (statements: { sql: string }[]) =>
    statements.map(({ sql }) => {
      if (sql.includes("FROM pwd_case_status")) return [{ case_number: WAGE, employer_slug: "example", employer_name: "Example Inc", job_title: "Data Engineer" }];
      if (sql.includes("FROM pwd_case_events")) return [{ case_number: WAGE, seen: ISSUED_AT }];
      if (sql.includes("FROM perm_live_recent")) return [{ case_number: PERM, filing_date: "2026-10-13", employer_name: "EXAMPLE INC", job_title: "Data Engineer" }];
      return [];
    }),
  );
});
afterEach(() => vi.useRealTimers());

async function savedCase(t: T, extra: Record<string, unknown> = {}, userId?: Id<"users">) {
  return await t.run(async (ctx) => {
    const user = userId ?? (await ctx.db.insert("users", { email: "firm@example.com" }));
    const caseId = await ctx.db.insert("cases", {
      userId: user, employerName: "Example Inc", positionTitle: "Data Engineer", beneficiaryIdentifier: "Client 1", caseNumber: WAGE, pwdCaseNumber: WAGE,
      liveStatus: "DETERMINATION ISSUED", caseStatus: "pwd", progressStatus: "working", rfiEntries: [], rfeEntries: [], notes: [], isProfessionalOccupation: false,
      isFavorite: false, priorityLevel: "normal", tags: [], calendarSyncEnabled: true, documents: [], recruitmentApplicantsCount: 0,
      additionalRecruitmentMethods: [], createdAt: 0, updatedAt: 0, ...extra,
    } as never);
    return { user, caseId };
  });
}
const notices = (t: T) => t.run((ctx) => ctx.db.query("notifications").collect());
const sweep = (t: T) => t.action(internal.savedCaseMatches.sweep, {});

describe("a saved case hears about the PERM that may follow its wage", () => {
  it("tells a firm's case and a person's own road once each, in the app only", async () => {
    const t = createTestContext();
    const firm = await savedCase(t);
    const own = await savedCase(t, { ownRoad: true }, await t.run((ctx) => ctx.db.insert("users", { email: "me@example.com" })));
    expect(await sweep(t)).toEqual({ looked: 2, told: 2 });
    expect(await sweep(t)).toEqual({ looked: 2, told: 0 });
    const got = await notices(t);
    expect(got).toHaveLength(2);
    expect(got.find((n) => n.caseId === firm.caseId)!.title).toBe("A PERM application that may be for this case");
    expect(got.find((n) => n.caseId === own.caseId)!.title).toBe("A PERM application that may be yours");
    expect(got.every((n) => n.message.includes(PERM) && n.emailSent === false)).toBe(true);
    expect(await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect())).toHaveLength(0);
  });

  it("tells each of two PERMs that fit once, and none when more than three do", async () => {
    const answers = query.getMockImplementation()!;
    const perms = (n: number) => Array.from({ length: n }, (_, i) => ({ case_number: `G-100-26286-29604${i}`, filing_date: "2026-10-13", employer_name: "EXAMPLE INC", job_title: "Data Engineer" }));
    const fits = (n: number) =>
      query.mockImplementation(async (statements: { sql: string }[]) =>
        Promise.all(statements.map(async (s) => (s.sql.includes("FROM perm_live_recent") ? perms(n) : (await answers([s]))[0]))),
      );
    const t = createTestContext();
    await savedCase(t);
    fits(4);
    expect((await sweep(t)).told).toBe(0);
    fits(2);
    expect((await sweep(t)).told).toBe(2);
    expect((await sweep(t)).told).toBe(0);
    const got = await notices(t);
    for (const { case_number } of perms(2)) expect(got.filter((n) => n.message.includes(case_number))).toHaveLength(1);
  });

  it("says nothing about a PERM another case of the account already holds", async () => {
    const t = createTestContext();
    const { user } = await savedCase(t);
    await savedCase(t, { caseNumber: PERM, pwdCaseNumber: undefined, liveStatus: "ANALYST REVIEW" }, user);
    expect((await sweep(t)).told).toBe(0);
  });

  it("stays quiet with the watch off, before the wage is issued, and after the determination expires", async () => {
    const t = createTestContext();
    await savedCase(t, { watchEnabled: false });
    await savedCase(t, { liveStatus: "IN PROCESS" });
    expect(await sweep(t)).toEqual({ looked: 0, told: 0 });
    await savedCase(t);
    vi.setSystemTime(Date.parse("2027-07-01T17:00:00Z"));
    expect((await sweep(t)).told).toBe(0);
  });
});
