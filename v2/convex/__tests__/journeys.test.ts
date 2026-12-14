import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestContext } from "../../test-utils/convex";
import { api } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { casePriorityDate } from "../lib/perm/calculators/priorityDate";
import { caseRoadView, nowStepLabel, type RoadCase } from "../lib/road/caseRoadView";

// Real journeys people posted, typed into a case the way the app saves one (cases.create: its date rules and its
// stage), then read back through the road the home and the case page draw. Each must save without a refusal and
// stand at the step the person was at. Dates are the posts' own; anything a post doesn't say is left blank.

type T = ReturnType<typeof createTestContext>;

async function makeUser(t: T, email: string): Promise<Id<"users">> {
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { email });
    await ctx.db.insert("authAccounts", { userId, provider: "password", providerAccountId: email, emailVerified: email });
    return userId;
  });
}

async function saved(fields: Record<string, unknown>): Promise<Doc<"cases">> {
  const t = createTestContext();
  const userId = await makeUser(t, "journey@example.com");
  const caseId = await t
    .withIdentity({ subject: userId })
    .mutation(api.cases.create, { employerName: "", positionTitle: "", ...fields } as never);
  const doc = await t.run((ctx) => ctx.db.get(caseId));
  if (!doc) throw new Error("not saved");
  return doc;
}

const road = (c: Doc<"cases">) => caseRoadView(c as unknown as RoadCase);
const stateOf = (c: Doc<"cases">, id: string) => road(c).find((s) => s.id === id)?.state;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-14T15:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

describe("real journeys save and stand where the person is", () => {
  it("Tampa: a family I-130 and I-485, the I-130 approved the day after the interview, the green card approved", async () => {
    const c = await saved({
      caseBasis: "family",
      i130FilingDate: "2022-10-13",
      i485FilingDate: "2025-10-01",
      i485InterviewDate: "2026-04-22",
      i130ApprovalDate: "2026-04-23",
      i485ApprovalDate: "2026-12-03",
    });
    expect(stateOf(c, "i485")).toBe("done");
    expect(road(c).some((s) => s.state === "now" && s.id !== "card")).toBe(false);
  });

  it("Providence: a spouse's I-130 and I-485 filed together, an I-485 RFE answered, approved the day after the interview", async () => {
    const c = await saved({
      caseBasis: "family",
      familyCategory: "IR",
      i130FilingDate: "2026-09-11",
      i485FilingDate: "2026-09-11",
      i485BiometricsDate: "2026-10-08",
      eadFilingDate: "2026-09-11",
      eadApprovalDate: "2026-10-09",
      i485InterviewDate: "2026-12-08",
      i130ApprovalDate: "2026-12-09",
      i485ApprovalDate: "2026-12-09",
      rfeEntries: [
        { id: "rfe-1", receivedDate: "2026-09-17", responseDueDate: "2026-10-17", responseSubmittedDate: "2026-10-13", createdAt: 1, form: "I-485" },
      ],
    });
    expect(stateOf(c, "i485")).toBe("done");
  });

  it("EB-3 India: a 2012 PERM filing, the I-485 filed Dec 2025 with no earlier dates typed, approved after a Dallas interview", async () => {
    const c = await saved({
      caseBasis: "employment",
      eta9089FilingDate: "2012-08-08",
      i485FilingDate: "2025-12-30",
      i485BiometricsDate: "2026-01-13",
      eadApprovalDate: "2026-04-10",
      i485InterviewDate: "2026-12-07",
      i485ApprovalDate: "2026-12-11",
    });
    expect(stateOf(c, "i485")).toBe("done");
  });

  it("Philadelphia NIW: the I-140 filed Feb 2025, the I-485 pending since April 2026 with biometrics and a work permit", async () => {
    const c = await saved({
      caseBasis: "employment",
      ebCategory: "EB-2-NIW",
      i140FilingDate: "2025-02-05",
      i485FilingDate: "2026-04-27",
      i485BiometricsDate: "2026-06-04",
      eadApprovalDate: "2026-11-20",
    });
    expect(road(c).some((s) => s.id === "perm" || s.id === "pwd")).toBe(false);
    expect(stateOf(c, "i485")).toBe("now");
    expect(nowStepLabel(c as unknown as RoadCase)).toMatch(/I-485/);
  });

  it("an NIW filed with its I-485 the same day", async () => {
    const c = await saved({ caseBasis: "employment", ebCategory: "EB-2-NIW", i140FilingDate: "2026-03-02", i485FilingDate: "2026-03-02" });
    expect(stateOf(c, "i485")).toBe("now");
  });

  it("a PERM case finishing abroad: certified, I-140 approved, documentarily complete at NVC", async () => {
    const c = await saved({
      caseBasis: "employment",
      greenCardPath: "consular",
      pwdFilingDate: "2023-09-01",
      pwdDeterminationDate: "2024-02-01",
      eta9089FilingDate: "2024-06-03",
      eta9089CertificationDate: "2025-08-20",
      i140FilingDate: "2025-09-10",
      i140ApprovalDate: "2025-11-04",
      nvcDocumentarilyCompleteDate: "2026-06-01",
    });
    expect(stateOf(c, "consular")).toBe("now");
  });

  it("a job change: a new PERM filed in 2025 keeps the 2019 priority date of an earlier approved I-140", async () => {
    const c = await saved({
      caseBasis: "employment",
      ebCategory: "EB-2",
      pwdFilingDate: "2024-08-01",
      pwdDeterminationDate: "2025-01-15",
      eta9089FilingDate: "2025-06-02",
      retainedPriorityDate: "2019-04-11",
    });
    expect(c.retainedPriorityDate).toBe("2019-04-11");
    expect(casePriorityDate(c)).toEqual({ date: "2019-04-11", from: "retained" });
  });

  it("a family F2A case abroad: the I-130 approved, waiting at NVC", async () => {
    const c = await saved({
      caseBasis: "family",
      familyCategory: "F2A",
      greenCardPath: "consular",
      i130FilingDate: "2023-05-01",
      i130ApprovalDate: "2024-08-01",
      nvcReceivedDate: "2024-09-15",
    });
    expect(stateOf(c, "i130")).toBe("done");
  });
});
