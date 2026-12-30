// @vitest-environment edge-runtime
/// <reference types="vite/client" />
/**
 * A case on any other USCIS form: nothing of it is kept while OTHER_ROAD is off; its days are only the ones its form
 * asks, in their order; and what it holds stays with the account alone, apart from the figures.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createAuthenticatedContext, createTestContext } from "../../test-utils/convex";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { extractCalendarEvents, getDefaultCalendarPreferences } from "../lib/calendarEventExtractor";
import { outsideNamesOf, outsideTodoWords } from "../lib/calendarNames";
import { calendarSyncCase } from "../lib/caseDates";
import { ownDatesOf } from "../lib/ownDates";
import { receiptsOfCase } from "../lib/caseReceipts";
import { COUNTED_FIELDS, countedFacts } from "../lib/countedFacts";
import { otherDaysOf, otherFormAsksOffice, otherProblems, otherWeekLines, OTHER_CASE_OFFICE_OPEN, OTHER_FORMS } from "../lib/otherForm";
import { otherPostedTime } from "../../src/lib/caseStepFigures";
import { OTHER_TEXT_FIELDS, withoutPersonalOnlyDetails } from "../lib/perm/greenCard";
import { calculateAutoStatus } from "../lib/perm/statusCalculation";
import { caseRoadView } from "../lib/road/caseRoadView";
import otherForms from "../../scripts/data/other_forms.json";

const TODAY = "2026-12-29";
const SAVED = { caseBasis: "other", otherForm: "i90", otherFilingDate: "2026-03-02", otherReceiptNumber: "IOE0000000001" };

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(`${TODAY}T17:00:00Z`), toFake: ["Date"] });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("while OTHER_ROAD is off", () => {
  beforeEach(() => vi.stubEnv("FIRM_ROADS_OPEN", "on"));

  it("refuses a new case, its details on any case, and a file holding one", async () => {
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "Person");
    await expect(user.mutation(api.cases.create, SAVED as never)).rejects.toThrow(/aren't open yet/);
    await expect(user.mutation(api.cases.create, { otherReceiptNumber: "IOE0000000001" })).rejects.toThrow(/aren't open yet/);
    await expect(
      user.mutation(api.cases.importCases, { cases: [{ employerName: "", beneficiaryIdentifier: "", ...SAVED } as never] }),
    ).rejects.toThrow(/aren't open yet/);
    const own = (await user.mutation(api.cases.create, {})) as Id<"cases">;
    await expect(user.mutation(api.cases.update, { id: own, otherFilingDate: "2026-03-02" })).rejects.toThrow(/aren't open yet/);
    await expect(user.mutation(api.myRoad.setBasis, { basis: "other" })).resolves.toMatchObject({ ok: false });
    await expect(user.mutation(api.myRoad.setGoal, { goal: "other" })).resolves.toMatchObject({ ok: false });
  });
});

describe("once it's on", () => {
  beforeEach(() => {
    vi.stubEnv("FIRM_ROADS_OPEN", "on");
    vi.stubEnv("OTHER_ROAD", "on");
  });

  it("keeps what the case was given, and refuses a day its form doesn't ask", async () => {
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "Person");
    const id = (await user.mutation(api.cases.create, SAVED as never)) as Id<"cases">;
    expect(await t.run((ctx) => ctx.db.get(id))).toMatchObject({ ...SAVED, progressStatus: "filed" });
    await expect(user.mutation(api.cases.update, { id, otherInterviewDate: "2026-09-01" })).rejects.toThrow(/doesn't keep this day/);
    // Made with no form yet, it takes nothing else until one is picked.
    const empty = (await user.mutation(api.cases.create, { caseBasis: "other" })) as Id<"cases">;
    await expect(user.mutation(api.cases.update, { id: empty, otherFilingDate: "2026-03-02" })).rejects.toThrow(/Pick the form/);
    await expect(user.mutation(api.cases.update, { id: empty, otherForm: "i90" })).resolves.toBeDefined();
  });

  it("adds it from the waiting side as a case of its own, beside the green card road", async () => {
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "Person");
    const road = (await user.mutation(api.myRoad.start, {})).caseId;
    const { caseId } = await user.mutation(api.myRoad.start, { basis: "other", form: "i131" });
    expect(caseId).not.toBe(road);
    const made = await t.run((ctx) => ctx.db.get(caseId));
    expect(made).toMatchObject({ caseBasis: "other", otherForm: "i131", ownCase: true });
    expect(made?.ownRoad).toBeUndefined();
    await expect(user.mutation(api.myRoad.start, { basis: "other", form: "i999" })).rejects.toThrow(/Pick the form/);
  });

  it("asks each of the sixteen forms only the days its list names", () => {
    expect(OTHER_FORMS.map((f) => f.id)).toEqual(otherForms.forms.map((f) => f.id));
    for (const f of otherForms.forms) expect(otherDaysOf(f.id).map((d) => d.id)).toEqual(f.dates);
  });
});

describe("the days", () => {
  const problems = (more: Record<string, unknown>) => otherProblems({ ...SAVED, ...more } as never, TODAY).map((p) => p.field);

  it("can't come before the filing, and a decision or a filing can't be ahead", () => {
    expect(problems({ otherBiometricsDate: "2026-03-01" })).toEqual(["otherBiometricsDate"]);
    expect(problems({ otherApprovalDate: "2026-03-01" })).toEqual(["otherApprovalDate"]);
    expect(problems({ otherRfeDate: "2026-12-30" })).toEqual(["otherRfeDate"]);
    expect(problems({ otherApprovalDate: "2026-12-30" })).toEqual(["otherApprovalDate"]);
    expect(problems({ otherFilingDate: "2027-01-04" })).toEqual(["otherFilingDate"]);
    expect(problems({ otherBiometricsDate: "2027-01-04" })).toEqual([]);
    expect(problems({ otherRfeDate: "2026-06-01", otherApprovalDate: "2026-05-01" })).toEqual(["otherApprovalDate"]);
    expect(problems({ otherFilingDate: "2026-02-30" })).toEqual(["otherFilingDate"]);
  });

  it("names a visa class only on an I-129 or an I-539, from that form's own list", () => {
    expect(problems({ otherClass: "h1b" })).toEqual(["otherClass"]);
    expect(problems({ otherForm: "i129", otherClass: "h1b" })).toEqual([]);
    expect(problems({ otherForm: "i539", otherClass: "h1b" })).toEqual(["otherClass"]);
  });

  it("keeps no request list, and no other kind of case holds these fields", () => {
    expect(problems({ rfeEntries: [{ receivedDate: "2026-06-01" }] })).toEqual(["rfeEntries"]);
    expect(otherProblems({ caseBasis: "i751", otherFilingDate: "2026-03-02" }, TODAY)).toHaveLength(1);
    expect(otherProblems({ caseBasis: "employment" }, TODAY)).toEqual([]);
  });
});

describe("where the case stands", () => {
  it("is filed, then approved, and a denial that stands stops it", () => {
    const status = (c: object) => calculateAutoStatus({ caseBasis: "other", ...c } as never);
    expect(status({ otherFilingDate: "2026-03-02" })).toEqual({ caseStatus: "i485", progressStatus: "filed" });
    expect(status({ otherFilingDate: "2026-03-02", otherApprovalDate: "2026-09-01" }).progressStatus).toBe("approved");
    const road = (c: object) => caseRoadView({ caseStatus: "i485", ...SAVED, ...c } as never).map((s) => [s.id, s.state]);
    expect(road({})).toEqual([["otherFiled", "done"], ["otherBiometrics", "now"], ["otherDecision", "ahead"]]);
    expect(road({ otherDenialDate: "2026-09-01" })).toEqual([["otherFiled", "done"], ["otherBiometrics", "done"], ["otherDecision", "stopped"]]);
  });
});

describe("who sees it", () => {
  it("gives its receipt the form the case names, and none while it names none", () => {
    expect(receiptsOfCase(SAVED as never)).toEqual([{ field: "otherReceiptNumber", form: "I-90", receipt: "IOE0000000001" }]);
    expect(receiptsOfCase({ otherReceiptNumber: "IOE0000000001" })).toEqual([]);
  });

  it("is never in a client's view or the assistant's", () => {
    const seen = withoutPersonalOnlyDetails({ ...SAVED, otherClass: "h1b" } as never) as Record<string, unknown>;
    expect([...OTHER_TEXT_FIELDS, "caseBasis"].filter((f) => f in seen)).toEqual([]);
  });

  it("counts its form and days, never its receipt", () => {
    expect(countedFacts(SAVED)).toEqual({ basis: "other", otherForm: "i90", otherFilingDate: "2026-03-02" });
    expect(COUNTED_FIELDS.other).not.toContain("otherReceiptNumber");
  });
});

describe("what leaves the app", () => {
  it("puts none of its days on a calendar outside the app, and all of them on the app's own", () => {
    const doc = { _id: "c1", caseStatus: "i485", progressStatus: "filed", calendarSyncEnabled: true, employerName: "", ...SAVED, otherBiometricsDate: "2027-01-05" } as never;
    expect(extractCalendarEvents(calendarSyncCase(doc), { ...getDefaultCalendarPreferences(), uscisAppointments: true }).events).toEqual([]);
    expect(ownDatesOf(doc, TODAY)?.map((d) => d.field)).toEqual(["otherFilingDate", "otherBiometricsDate"]);
  });

  it("never carries a given name for a form whose timelines aren't listed", () => {
    vi.stubEnv("CALENDAR_CASE_NAMES_OPEN", "on");
    const c = (otherForm: string) => outsideNamesOf({ caseBasis: "other", otherForm, beneficiaryIdentifier: "Mum's papers", roadName: "Mum's papers" } as never);
    expect(c("i90").roadName).toBeDefined();
    for (const form of ["i601", "i601a", "i730"]) expect(c(form).roadName).toBeUndefined();
  });

  it("drops every typed field of a never-listed form's case, and its to-dos' words", () => {
    for (const otherForm of ["i601", "i601a", "i730"]) {
      const c = { caseBasis: "other", otherForm, employerName: "I-601A waiver", beneficiaryIdentifier: "my waiver", internalCaseNumber: "I-730 spouse" };
      expect(outsideNamesOf(c as never)).toEqual({ employerName: "", beneficiaryIdentifier: "", internalCaseNumber: undefined });
      expect(outsideTodoWords(c as never, "Send the waiver papers")).toBe("");
    }
  });

  it("names an appointment in the Monday email only while it's ahead, within its month, and undecided", () => {
    const lines = (more: object) => otherWeekLines({ ...SAVED, ...more }, TODAY, (d) => d);
    expect(lines({ otherBiometricsDate: "2027-01-05" })).toEqual(["Your biometrics appointment is on 2027-01-05."]);
    expect(lines({ otherBiometricsDate: "2026-12-28" })).toEqual([]);
    expect(lines({ otherInterviewDate: "2027-03-01" })).toEqual([]);
    expect(lines({ otherBiometricsDate: "2027-01-05", otherDenialDate: "2026-12-01" })).toEqual([]);
  });
});

describe("the field office on an N-600 or N-600K", () => {
  it("is asked and read only for the forms USCIS posts by office, and only once switched on", () => {
    expect(otherFormAsksOffice("n600", true)).toBe(true);
    expect(otherFormAsksOffice("n600k", true)).toBe(true);
    expect(otherFormAsksOffice("i90", true)).toBe(false);
    expect(otherFormAsksOffice("n600")).toBe(OTHER_CASE_OFFICE_OPEN);
    const row = (office: string, posted: number) => ({ form: "N-600", subtype: "161A", office, posted });
    const posted = { published: TODAY, newest: [row("AAA", 4), row("BBB", 9)] } as never;
    const other = { id: "n600", form: "N-600", visa: null };
    expect(otherPostedTime(posted, TODAY, other, { code: "BBB", name: "Bee" }, true)).toMatchObject({ min: 9, max: 9, where: "Bee field office" });
    expect(otherPostedTime(posted, TODAY, other, { code: "BBB", name: "Bee" }, false)).toMatchObject({ min: 4, max: 9 });
  });
});
