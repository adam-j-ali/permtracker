/**
 * Which kind of petition an EB-4 or H-1B case is (lib/petitionKind.ts). A kind can say a person was abused as a child, so
 * the Privacy Policy keeps it to one use, USCIS's posted time on the case's own pages: this holds each way out of it shut
 * (the assistant, a firm's client view, the public figures, the emails, the case list and the day to ask USCIS).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createAuthenticatedContext, createTestContext, setupSchedulerTests } from "../../test-utils/convex";
import { inquiryAsks } from "../../src/lib/caseInquiry";
import { postedKindWords, type StepFiguresPayload } from "../../src/lib/caseStepEstimates";
import { api } from "../_generated/api";
import { filterBySearch, projectCaseForCard } from "../lib/caseListHelpers";
import { clientCaseView } from "../lib/clientCaseLinks";
import { countedFacts } from "../lib/countedFacts";
import { digestRoadRowsOf, roadDecisionLine } from "../lib/digestRoads";
import { withoutPersonalOnlyDetails } from "../lib/perm/greenCard";
import { PETITION_KINDS, petitionKindOf } from "../lib/petitionKind";

setupSchedulerTests();
const turn = (on: boolean) => vi.stubEnv("PETITION_KIND_OPEN", on ? "on" : "");
afterEach(() => vi.unstubAllEnvs());

const EB4 = { employerName: "Acme", positionTitle: "Minister", ebCategory: "EB-4" as const, i140FilingDate: "2026-06-01" };
const H1B = { employerName: "Acme", positionTitle: "Engineer", caseType: "h1b" as const, h1bFilingDate: "2026-06-01" };

describe("the kind of petition on a case", () => {
  it("isn't kept while the switch is off", async () => {
    turn(false);
    const me = await createAuthenticatedContext(createTestContext(), "Owner");
    expect(await me.query(api.myRoad.petitionKindOpen, {})).toBe(false);
    await expect(me.mutation(api.cases.create, { ...EB4, petitionKind: "eb4-religious" })).rejects.toThrow(/V-PK-01/);
    const id = await me.mutation(api.cases.create, EB4);
    await expect(me.mutation(api.cases.update, { id, petitionKind: "eb4-religious" })).rejects.toThrow(/V-PK-01/);
  });

  it("never has the days it dates kept to be scored, nor a work visa petition's", async () => {
    turn(true);
    vi.stubEnv("ESTIMATE_SCORING", "on");
    const t = createTestContext();
    const me = await createAuthenticatedContext(t, "Owner");
    const window = { basis: "posted", from: "2027-06-17", to: "2027-06-17" };
    const eb4 = await me.mutation(api.cases.create, { ...EB4, petitionKind: "eb4-religious" });
    const h1b = await me.mutation(api.cases.create, { ...H1B, petitionKind: "h1b-extension" });
    const eb2 = await me.mutation(api.cases.create, { ...EB4, ebCategory: "EB-2" });
    await me.mutation(api.estimateRecords.note, { caseId: eb4, step: "i140", ...window });
    await me.mutation(api.estimateRecords.note, { caseId: h1b, step: "visaPetition", ...window });
    await me.mutation(api.estimateRecords.note, { caseId: eb2, step: "i140", ...window });
    expect((await t.run((ctx) => ctx.db.query("estimateRecords").collect())).map((r) => r.caseId)).toEqual([eb2]);
  });

  it("is kept from its own case's list, cleared at any time, and gone once the category it belonged to is", async () => {
    turn(true);
    const t = createTestContext();
    const me = await createAuthenticatedContext(t, "Owner");
    const read = (id: string) => t.run(async (ctx) => (await ctx.db.get(id as never)) as Record<string, unknown>);
    const id = await me.mutation(api.cases.create, { ...EB4, petitionKind: "eb4-juvenile" });
    expect(await read(id)).toMatchObject({ petitionKind: "eb4-juvenile" });
    // An H-1B's kind on an EB-4, a made-up one, and any kind on a case that has none.
    for (const petitionKind of ["h1b-change", "vawa"]) await expect(me.mutation(api.cases.update, { id, petitionKind })).rejects.toThrow(/from the list/);
    await expect(me.mutation(api.cases.create, { ...EB4, ebCategory: "EB-2", petitionKind: "eb4-religious" })).rejects.toThrow(/Only an EB-4 or H-1B/);
    await me.mutation(api.cases.update, { id, ebCategory: "EB-2" });
    expect(await read(id)).not.toHaveProperty("petitionKind");

    const visa = await me.mutation(api.cases.create, { ...H1B, petitionKind: "h1b-extension" });
    expect(await read(visa)).toMatchObject({ petitionKind: "h1b-extension" });
    turn(false);
    await me.mutation(api.cases.update, { id: visa, petitionKind: null });
    expect(await read(visa)).not.toHaveProperty("petitionKind");
  });

  it("reads each kind on its own case alone", () => {
    for (const k of PETITION_KINDS) {
      const own = k.of === "h1b" ? { caseType: "h1b" } : { ebCategory: "EB-4" };
      const other = k.of === "h1b" ? { ebCategory: "EB-4" } : { caseType: "h1b" };
      expect(petitionKindOf({ ...own, petitionKind: k.value })?.subtype).toBe(k.subtype);
      expect(petitionKindOf({ ...other, petitionKind: k.value })).toBeNull();
    }
  });
});

describe("the kind of petition stays on the case's own pages", () => {
  beforeEach(() => turn(true));
  const TODAY = "2026-12-14";
  const TELLS = /petitionKind|juvenile|eb4-|h1b-ext/i;
  const base = {
    _id: "case123", _creationTime: 1, employerName: "Acme", positionTitle: "Worker", beneficiaryIdentifier: "", caseStatus: "i140", progressStatus: "filed",
    isProfessionalOccupation: false, additionalRecruitmentMethods: [], recruitmentApplicantsCount: 0, calendarSyncEnabled: true, isFavorite: false,
    priorityLevel: "normal", notes: [], tags: [], documents: [], rfiEntries: [], rfeEntries: [], createdAt: 1, updatedAt: 1,
  };
  const eb4 = { ...base, ownRoad: true, caseBasis: "employment", ebCategory: "EB-4", i140FilingDate: "2026-06-01", i140ReceiptDate: "2026-06-03", petitionKind: "eb4-juvenile" };
  const h1b = { ...base, caseType: "h1b", h1bFilingDate: "2026-06-01", petitionKind: "h1b-extension" };
  const time = { min: 23.5, max: 23.5, postedOn: "2026-12-09", where: "Service Center Operations" };
  const figures = { steps: { i140: { community: null } }, petitions: { "I-360|135B": time, "I-129|137-H1B3": time } } as unknown as StepFiguresPayload;

  it("never reaches the assistant, a firm's client, the public figures or the case list", () => {
    for (const c of [eb4, h1b]) {
      expect(JSON.stringify(withoutPersonalOnlyDetails(c))).not.toMatch(TELLS);
      expect(JSON.stringify(clientCaseView(c as never))).not.toMatch(TELLS);
      expect(JSON.stringify(countedFacts(c))).not.toMatch(TELLS);
      const card = projectCaseForCard(c as never, TODAY);
      expect(JSON.stringify(card)).not.toMatch(TELLS);
      expect(filterBySearch([card], "juvenile")).toEqual([]);
    }
  });

  it("dates nothing in the Monday email, though the case page has the time", () => {
    expect(postedKindWords(figures, eb4, (d) => d)).toContain("23.5 months");
    const [road] = digestRoadRowsOf([eb4] as never, new Set(["case123"]), TODAY);
    expect(JSON.stringify(road)).not.toMatch(TELLS);
    expect(road!.decision ? roadDecisionLine(figures, road!.decision, TODAY) : null).toBeNull();
  });

  it("never picks the day a person can ask USCIS about the petition, which is emailed", () => {
    expect(inquiryAsks(eb4, TODAY)).toEqual([]);
  });
});
