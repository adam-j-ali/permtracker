import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The page-context tool reads the case the person is looking at. A read that fails is said to the model, so it
 * never tells the person it can't see the case, or answers about it from nothing.
 */
vi.mock("server-only", () => ({}));
const fetchQuery = vi.fn();
vi.mock("convex/nextjs", () => ({ fetchQuery: (...a: unknown[]) => fetchQuery(...a), fetchAction: vi.fn(), fetchMutation: vi.fn() }));
vi.mock("@/lib/sentry", () => ({ captureError: vi.fn() }));

const { createTools } = await import("../create-tools");

const CASE_ID = "k577zsgc2hqkypgjp070hhnh458g4dyg";
const pageContext = { path: `/cases/${CASE_ID}`, pageType: "case-detail", timestamp: 1, currentCaseId: CASE_ID };

type Exec = (input: { includeVisibleCaseData?: boolean }, options: object) => Promise<Record<string, unknown>>;
const run = (input: { includeVisibleCaseData?: boolean }) => {
  const tools = createTools("token", null, undefined, "confirm", pageContext as never);
  return (tools.getPageContext as unknown as { execute: Exec }).execute(input, {}).then((r) => r.pageContext as Record<string, unknown>);
};

beforeEach(() => {
  fetchQuery.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("getPageContext", () => {
  it("hands over the case on screen when it reads", async () => {
    fetchQuery.mockResolvedValue({ _id: CASE_ID, employerName: "Acme Corp" });
    const out = await run({ includeVisibleCaseData: true });
    expect(out.currentCaseData).toMatchObject({ employerName: "Acme Corp" });
    expect(out.currentCaseDataError).toBeUndefined();
  });

  it("never hands over the case's immigration court or its hearings", async () => {
    fetchQuery.mockResolvedValue({
      _id: CASE_ID,
      employerName: "Acme Corp",
      immigrationCourt: "miami-florida",
      courtHearings: [{ id: "hearing-1765000000000-a1", date: "2027-02-01", kind: "master" }],
    });
    const out = await run({ includeVisibleCaseData: true });
    expect(out.currentCaseData).toEqual({ _id: CASE_ID, employerName: "Acme Corp" });
  });

  it("never hands over an asylum case's details, the field office or the NVC case number", async () => {
    fetchQuery.mockResolvedValue({
      _id: CASE_ID,
      employerName: "Acme Corp",
      caseBasis: "asylum",
      i589FilingDate: "2026-03-01",
      i589ReceiptNumber: "ZLA0000000000",
      asylumOffice: "newark",
      asylumInterviewDate: "2026-12-16",
      asylumDecisionDate: "2026-12-20",
      i485FieldOffice: "NYC",
      nvcCaseNumber: "MBA2026123456",
    });
    const out = await run({ includeVisibleCaseData: true });
    expect(out.currentCaseData).toEqual({ _id: CASE_ID, employerName: "Acme Corp" });
  });

  it("never hands over the owner, the employer's tax number or where a file opens", async () => {
    fetchQuery.mockResolvedValue({
      _id: CASE_ID,
      userId: "u1",
      employerName: "Acme Corp",
      employerFein: "12-3456789",
      documents: [{ id: "d1", name: "ad.pdf", url: "https://files.example/d1", storageId: "s1" }],
    });
    const out = await run({ includeVisibleCaseData: true });
    expect(out.currentCaseData).toEqual({ _id: CASE_ID, employerName: "Acme Corp", documents: [{ name: "ad.pdf" }] });
  });

  it("says the case couldn't be read when the read fails", async () => {
    fetchQuery.mockRejectedValue(new Error("fetch failed"));
    const out = await run({ includeVisibleCaseData: true });
    expect(out.currentCaseData).toBeUndefined();
    expect(String(out.currentCaseDataError)).toMatch(/couldn't be read just now/);
    expect(out.currentCaseId).toBe(CASE_ID);
  });
});

describe("checkRecruitmentDates", () => {
  const check = (input: object) =>
    (createTools("token", null, undefined, "confirm", undefined, undefined, "does this Sunday ad date work").checkRecruitmentDates as unknown as { execute: Exec }).execute(input, {}) as Promise<Record<string, unknown>>;

  it("never answers for a saved case it couldn't read", async () => {
    fetchQuery.mockRejectedValue(new Error("fetch failed"));
    const out = await check({ caseId: CASE_ID, sundayAdSecondDate: "2027-03-14" });
    expect(out.error).toMatch(/couldn't be read/);
    expect(out.dates).toBeUndefined();
  });

  it("changes nothing, and comes only when a date like that is asked about", async () => {
    expect((await check({ sundayAdFirstDate: "2027-03-14" })).problems).toEqual([]);
    expect(fetchQuery).not.toHaveBeenCalled();
    expect(createTools("token", null, undefined, "confirm", undefined, undefined, "thank you").checkRecruitmentDates).toBeUndefined();
  });
});

describe("myRoad", () => {
  it("is given to the waiting side alone: someone managing cases has no home of their own to read", () => {
    expect(createTools("token", null, undefined, "confirm", undefined, "waiting").myRoad).toBeDefined();
    expect(createTools("token", null, undefined, "confirm", undefined, "managing").myRoad).toBeUndefined();
    expect(createTools("token").myRoad).toBeUndefined();
  });
});

describe("a card to approve", () => {
  it("hands the model what it asked for, never the lists that will be stored", async () => {
    fetchQuery.mockResolvedValue({ valid: true, errors: [], warnings: [], cascaded: [], caseStatus: "i485", progressStatus: "waiting_intake" }).mockResolvedValueOnce({
      _id: CASE_ID,
      employerName: "Self",
      caseBasis: "n400",
      caseStatus: "i485",
      progressStatus: "waiting_intake",
      updatedAt: 1,
      rfeEntries: [
        { id: "rfe-1", form: "N-400", title: "Tax transcripts", description: "Owed 2024", receivedDate: "2026-05-01", responseDueDate: "2026-07-24", responseSubmittedDate: "2026-06-01", createdAt: 1 },
      ],
    });
    const tools = createTools("token", null, undefined, "confirm", pageContext as never);
    const asked = { caseId: CASE_ID, rfeForm: "I-485", addRfe: { receivedDate: "2026-12-01", responseDueDate: "2027-02-23" } };
    const out = await (tools.updateCase as unknown as { execute: (i: object, o: object) => Promise<Record<string, unknown>> }).execute(asked, { toolCallId: "t1" });
    expect(out).toMatchObject({ requiresPermission: true, arguments: asked });
    expect(JSON.stringify(out)).not.toMatch(/Tax transcripts|Owed 2024|N-400/);
  });
});
