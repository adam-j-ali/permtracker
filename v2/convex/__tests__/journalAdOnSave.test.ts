import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestContext } from "../../test-utils/convex";
import { api } from "../_generated/api";

/**
 * A professional journal ad in place of one Sunday ad (lib/perm/recruitment/journalAd.ts), through the save itself: the
 * server takes a day that isn't a Sunday only while the case is a professional occupation and the choice is made.
 */
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-14T15:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

const CASE = {
  employerName: "Acme Corp",
  positionTitle: "Physicist",
  isProfessionalOccupation: true,
  jobOrderStartDate: "2026-09-08",
  jobOrderEndDate: "2026-10-08",
  noticeOfFilingStartDate: "2026-09-08",
  noticeOfFilingEndDate: "2026-09-22",
  sundayAdFirstDate: "2026-09-06",
  sundayAdSecondDate: "2026-09-02", // a Wednesday, before the Sunday ad
};

describe("saving a professional journal ad", () => {
  async function account() {
    const t = createTestContext();
    const userId = await t.run((ctx) => ctx.db.insert("users", { email: "journal@example.com" }));
    return { t, as: t.withIdentity({ subject: userId }) };
  }

  it("refuses the day without the choice, and takes it with it, the 180 days running from the journal ad", async () => {
    const { t, as } = await account();
    await expect(as.mutation(api.cases.create, CASE as never)).rejects.toThrow(/V-REC-02/);
    const id = await as.mutation(api.cases.create, { ...CASE, sundayAdSecondInJournal: true, sundayAdJournalName: "Physics Letters" } as never);
    const kept = await t.run((ctx) => ctx.db.get(id));
    expect(kept).toMatchObject({ sundayAdSecondInJournal: true, sundayAdJournalName: "Physics Letters", recruitmentStartDate: "2026-09-02", filingWindowCloses: "2027-03-01" });
  });

  it("refuses to untick either box while the day stands, and drops the name when it's cleared", async () => {
    const { t, as } = await account();
    const id = await as.mutation(api.cases.create, { ...CASE, sundayAdSecondInJournal: true, sundayAdJournalName: "Physics Letters" } as never);
    await expect(as.mutation(api.cases.update, { id, isProfessionalOccupation: false } as never)).rejects.toThrow(/V-REC-02/);
    await expect(as.mutation(api.cases.update, { id, sundayAdSecondInJournal: false } as never)).rejects.toThrow(/V-REC-02/);
    await as.mutation(api.cases.update, { id, sundayAdSecondInJournal: false, sundayAdSecondDate: "2026-09-13", sundayAdJournalName: null } as never);
    const kept = await t.run((ctx) => ctx.db.get(id));
    expect(kept).toMatchObject({ sundayAdSecondInJournal: false, sundayAdSecondDate: "2026-09-13", recruitmentStartDate: "2026-09-06" });
    expect(kept?.sundayAdJournalName).toBeUndefined();
  });
});
