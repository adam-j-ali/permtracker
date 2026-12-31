/** A request for evidence the assistant isn't given is never answered "no", and nothing changes while both switches are off. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ open: true }));
const answers: Record<string, unknown> = {};
vi.mock("server-only", () => ({}));
vi.mock("@convex/lib/ownFilingRfe", () => ({
  get OWN_FILING_RFE_OPEN() {
    return state.open;
  },
}));
vi.mock("@convex/lib/laterDecisions", async (original) => ({
  ...(await original<object>()),
  get LATER_DECISIONS_OPEN() {
    return state.open;
  },
}));
vi.mock("convex/nextjs", async () => {
  const { getFunctionName } = await import("convex/server");
  return { fetchQuery: vi.fn(async (f: never) => answers[getFunctionName(f)]) };
});
// The home's figures come from routes a private road never reaches.
vi.mock("@/lib/db/bulletinReading", () => ({ lineReading: vi.fn() }));
vi.mock("@/app/api/consular-scheduling/route", () => ({ GET: vi.fn() }));
vi.mock("@/app/api/my-receipts/route", () => ({ GET: vi.fn() }));
vi.mock("@/app/api/plan/route", () => ({ GET: vi.fn() }));
vi.mock("@/app/api/step-estimates/route", () => ({ GET: vi.fn() }));
vi.mock("@/app/api/uscis-inquiry/route", () => ({ GET: vi.fn() }));
vi.mock("@/lib/db/homeFigures", () => ({ readHomeFigures: vi.fn() }));

const { annotateCaseQuery, annotateRequestSearch } = await import("../limits");
const { buildSystemPrompt, getSystemPrompt } = await import("../system-prompt");
const { readHomeForChat } = await import("@/lib/greenCard/homeForChat");

const LINE = /never a "no".*the case's own page shows any that's saved/;
const NONE = { cases: [], count: 0 };

beforeEach(() => {
  state.open = true;
  answers["cases:list"] = [{ _id: "c1", caseType: "green-card", caseBasis: "asylum", caseStatus: "i485", progressStatus: "filed", roadShown: true }];
  answers["caseReceipts:mine"] = { receipts: [], followed: [] };
});

describe("while a request can be kept on the person's own filing", () => {
  it("both sides' instructions say finding none isn't a no", () => {
    for (const side of ["waiting", "managing"] as const) {
      expect(buildSystemPrompt(side)).toMatch(LINE);
      expect(getSystemPrompt({ side, currentDate: "2026-12-24" })).toMatch(LINE);
    }
  });

  it("a search by request says it when none is found, by list or by count, and when it lists the cases without one", () => {
    expect(annotateRequestSearch(NONE, true)._ai_instruction).toMatch(LINE);
    expect(annotateRequestSearch({ count: 0 }, true)._ai_instruction).toMatch(LINE);
    expect(annotateRequestSearch({ cases: [{ a: 1 }], count: 1 }, false)._ai_instruction).toMatch(LINE);
  });

  it("keeps a capped list's own words beside it", () => {
    const said = annotateRequestSearch(annotateCaseQuery({ cases: [1], count: 3 }), false)._ai_instruction;
    expect(said).toMatch(/1 of 3/);
    expect(said).toMatch(LINE);
  });

  it("leaves a request it found, another search and an error alone", () => {
    const found = { cases: [{ a: 1 }], count: 1 };
    expect(annotateRequestSearch(found, true)).toBe(found);
    expect(annotateRequestSearch(NONE, undefined)).toBe(NONE);
    const err = { error: "The cases couldn't be read just now." };
    expect(annotateRequestSearch(err, true)).toBe(err);
  });

  it("a road kept to the person's own pages says it", async () => {
    expect((await readHomeForChat("t")).note).toMatch(LINE);
  });

  it("names no kind of case, which the assistant isn't told", () => {
    const line = annotateRequestSearch(NONE, true)._ai_instruction!;
    expect(line).not.toMatch(/N-400|I-751|I-821|I-129|I-730|asyl|TPS|DACA|citizenship|own filing/i);
  });
});

describe("while both are off", () => {
  beforeEach(() => {
    state.open = false;
  });

  it("nothing says it", async () => {
    expect(buildSystemPrompt("waiting")).not.toMatch(LINE);
    expect(buildSystemPrompt("managing")).not.toMatch(LINE);
    expect(annotateRequestSearch(NONE, true)).toBe(NONE);
    const note = (await readHomeForChat("t")).note;
    expect(note).toMatch(/kept for the person's own pages/);
    expect(note).not.toMatch(LINE);
  });
});
