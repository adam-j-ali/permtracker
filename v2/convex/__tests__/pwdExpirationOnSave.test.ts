import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestContext } from "../../test-utils/convex";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { resolvePwdExpirationDate } from "../lib/derivedCalculations";
import { calculatePWDExpiration } from "../lib/perm/calculators/pwd";

/**
 * A case that holds a prevailing wage determination date always stores its expiration: the one typed (what DOL
 * printed) wins, else the one rule's day. The PERM filing window closes no later than it, so a case saved without it
 * (an import, a fill from DOL's record) once left the window uncapped and "Expires" blank on the case page.
 */

type T = ReturnType<typeof createTestContext>;

async function makeUser(t: T): Promise<Id<"users">> {
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { email: "pwd@example.com" });
    await ctx.db.insert("authAccounts", { userId, provider: "password", providerAccountId: "pwd@example.com", emailVerified: "pwd@example.com" });
    return userId;
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-14T15:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

describe("the wage determination's expiration on save", () => {
  it("keeps the day typed, derives it from the determination when none was typed, and leaves it blank without one", () => {
    expect(resolvePwdExpirationDate("2026-07-20", "2027-06-29")).toBe("2027-06-29");
    expect(resolvePwdExpirationDate("2026-07-20", undefined)).toBe(calculatePWDExpiration("2026-07-20"));
    expect(resolvePwdExpirationDate(undefined, undefined)).toBeUndefined();
    expect(resolvePwdExpirationDate("not a day", null)).toBeUndefined();
  });

  it("stores it on create and on an edit that adds the determination, and the filing window closes no later", async () => {
    // Arrange
    const t = createTestContext();
    const userId = await makeUser(t);
    const as = t.withIdentity({ subject: userId });

    // Act: created with the determination and recruitment, no expiration typed
    const caseId = await as.mutation(api.cases.create, {
      employerName: "Acme Corp",
      positionTitle: "Engineer",
      pwdFilingDate: "2026-01-12",
      pwdDeterminationDate: "2026-07-20",
      sundayAdFirstDate: "2026-09-06",
      sundayAdSecondDate: "2026-09-13",
      jobOrderStartDate: "2026-09-08",
    } as never);
    const created = await t.run((ctx) => ctx.db.get(caseId));

    // Assert
    const expires = calculatePWDExpiration("2026-07-20");
    expect(created?.pwdExpirationDate).toBe(expires);
    expect(created?.filingWindowCloses && created.filingWindowCloses <= expires).toBe(true);

    // Act: a second case gets its determination by an edit
    const other = await as.mutation(api.cases.create, { employerName: "Beta LLC", positionTitle: "Analyst", pwdFilingDate: "2026-02-02" } as never);
    await as.mutation(api.cases.update, { id: other, pwdDeterminationDate: "2026-08-03" } as never);
    const edited = await t.run((ctx) => ctx.db.get(other));

    // Assert
    expect(edited?.pwdExpirationDate).toBe(calculatePWDExpiration("2026-08-03"));
  });

  it("leaves it out where it would refuse the case's own dates, so an older case keeps saving", async () => {
    // Arrange: an older case whose recruitment began, and ETA 9089 went in, after the day the rule gives (V-ETA-03)
    const t = createTestContext();
    const userId = await makeUser(t);
    const as = t.withIdentity({ subject: userId });
    const caseId = await as.mutation(api.cases.create, {
      employerName: "Gamma Inc",
      positionTitle: "Designer",
      pwdFilingDate: "2024-10-01",
      pwdDeterminationDate: "2025-01-15",
      sundayAdFirstDate: "2025-07-13",
      sundayAdSecondDate: "2025-07-20",
      jobOrderStartDate: "2025-07-14",
      eta9089FilingDate: "2025-09-15",
    } as never);

    // Act: an edit that touches nothing about the wage request
    await as.mutation(api.cases.update, { id: caseId, positionTitle: "Senior Designer" } as never);
    const saved = await t.run((ctx) => ctx.db.get(caseId));

    // Assert: the edit saved, and no derived day was stored that the case's dates contradict
    expect(saved?.positionTitle).toBe("Senior Designer");
    expect(saved?.pwdExpirationDate).toBeUndefined();
  });
});

