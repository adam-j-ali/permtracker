/**
 * The ground a visa was refused on can say a person has a criminal record. The Privacy Policy keeps it, and the day, to
 * the case's own page: this holds each way out of it shut (the assistant, a client's view, the case search, the emails,
 * a calendar outside the app and the public figures). The other details whose line says "on your case" stay out of the
 * Monday email the same way.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestContext } from "../../test-utils/convex";
import { internal } from "../_generated/api";
import type { Doc } from "../_generated/dataModel";
import { extractCalendarEvents, getDefaultCalendarPreferences } from "../lib/calendarEventExtractor";
import { formatCalendarEvent } from "../lib/calendarHelpers";
import { calendarSyncCase } from "../lib/caseDates";
import { filterBySearch, projectCaseForCard } from "../lib/caseListHelpers";
import { clientCaseView } from "../lib/clientCaseLinks";
import { UPDATED_LINE, digestRoadsOf, roadMovesThisWeek } from "../lib/digestRoads";
import { withoutPersonalOnlyDetails } from "../lib/perm/greenCard";
import { buildDefaultProfile } from "../lib/userDefaults";

const TODAY = "2026-12-14";
const REFUSED = "2026-12-10";
const TELLS = /refus|crime|criminal|212\(a\)|December 10|2026-12-10/i;

const CASE = {
  _id: "case123",
  _creationTime: 1,
  employerName: "Acme",
  positionTitle: "Engineer",
  beneficiaryIdentifier: "",
  caseStatus: "i140",
  progressStatus: "working",
  greenCardPath: "consular",
  ownRoad: true,
  consularInterviewDate: "2026-12-09",
  visaRefusalDate: REFUSED,
  visaRefusalGround: "criminal",
  isProfessionalOccupation: false,
  additionalRecruitmentMethods: [],
  recruitmentApplicantsCount: 0,
  calendarSyncEnabled: true,
  isFavorite: false,
  priorityLevel: "normal",
  notes: [],
  tags: [],
  documents: [],
  rfiEntries: [],
  rfeEntries: [],
  createdAt: 1,
  updatedAt: 1,
};
const doc = CASE as unknown as Doc<"cases">;

describe("a visa refusal and its ground", () => {
  beforeEach(() => vi.stubEnv("VISA_REFUSAL_OPEN", "on"));
  afterEach(() => vi.unstubAllEnvs());

  it("never reach the assistant or a firm's client", () => {
    expect(JSON.stringify(withoutPersonalOnlyDetails(doc))).not.toMatch(TELLS);
    expect(JSON.stringify(clientCaseView(doc))).not.toMatch(TELLS);
  });

  it("never reach the case list's cards or its search", () => {
    const card = projectCaseForCard(doc as never, TODAY);
    expect(JSON.stringify(card)).not.toMatch(TELLS);
    for (const typed of ["criminal", "crime", "refused", REFUSED]) expect(filterBySearch([card], typed), typed).toEqual([]);
  });

  it("never reach the Monday email", () => {
    expect(roadMovesThisWeek(CASE as never, TODAY)).toEqual(["Interview on Wednesday, December 9."]);
    const only = { ...CASE, consularInterviewDate: "2026-11-02" };
    const [road] = digestRoadsOf([only] as never, new Set(["case123"]), TODAY);
    expect(road!.moves).toEqual([UPDATED_LINE]);
    expect(JSON.stringify(road)).not.toMatch(TELLS);
  });

  it("never reach a calendar outside the app, in a title, a description or a day", () => {
    expect(JSON.stringify(calendarSyncCase(doc))).not.toMatch(TELLS);
    const events = extractCalendarEvents(calendarSyncCase(doc), getDefaultCalendarPreferences(), TODAY).events.map(formatCalendarEvent);
    expect(JSON.stringify(events)).not.toMatch(TELLS);
  });

  it("never reach the public figures, from an account that counts its cases", async () => {
    const t = createTestContext();
    await t.run(async (ctx) => {
      const userId = await ctx.db.insert("users", { email: "in@example.com" });
      await ctx.db.insert("userProfiles", { ...buildDefaultProfile(userId), countCaseDates: true, countCaseDatesAt: 1 });
      const { _id, _creationTime, ...row } = CASE;
      await ctx.db.insert("cases", { ...row, userId, i140FilingDate: "2026-07-01" } as never);
    });
    const rows = await t.query(internal.caseFigures.exportForMerge, {});
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toMatch(TELLS);
  });
});

describe("the other details kept for the case's own page", () => {
  it("stay out of the Monday email: how a case was decided, an I-730, and the two appointments", () => {
    const asylum = {
      ...CASE,
      caseBasis: "asylum",
      visaRefusalDate: undefined,
      consularInterviewDate: undefined,
      asylumDecisionDate: "2026-12-08",
      asylumOfficeOutcome: "referred",
      asylumJudgeDecisionDate: "2026-12-09",
      judgeOutcome: "removal",
      asylumBiometricsDate: "2026-12-10",
      i730FilingDate: "2026-12-11",
    };
    expect(roadMovesThisWeek(asylum as never, TODAY)).toEqual(["Asylum decided on Tuesday, December 8."]);
    const family = { ...CASE, caseBasis: "family", visaRefusalDate: undefined, consularInterviewDate: undefined, i130FilingDate: "2026-12-08", i130InterviewDate: "2026-12-10" };
    expect(roadMovesThisWeek(family as never, TODAY)).toEqual(["I-130 filed on Tuesday, December 8."]);
  });
});
