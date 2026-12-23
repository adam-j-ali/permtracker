import { beforeEach, describe, expect, it, vi } from "vitest";

import { getFunctionName, type FunctionReference } from "convex/server";

/**
 * The assistant's reading of the home page: the case the home draws, without what the Privacy Policy keeps for the
 * person's own pages, and with no case or receipt number in the answer.
 */
vi.mock("server-only", () => ({}));
const answers: Record<string, unknown> = {};
vi.mock("convex/nextjs", () => ({ fetchQuery: vi.fn(async (f: FunctionReference<"query">) => answers[getFunctionName(f)]) }));
const asked: string[] = [];
const reply = (body: unknown) => async (req: Request) => {
  const u = new URL(req.url);
  asked.push(u.pathname + u.search);
  return body === null ? new Response(null, { status: 503 }) : Response.json(body);
};
vi.mock("@/app/api/bulletin-line/route", () => ({ GET: (r: Request) => reply(null)(r) }));
vi.mock("@/app/api/consular-scheduling/route", () => ({ GET: (r: Request) => reply(null)(r) }));
vi.mock("@/app/api/my-receipts/route", () => ({ GET: (r: Request) => reply({ ok: true, figures: {}, roads: {}, unreadable: [], steps: null, around: {} })(r) }));
vi.mock("@/app/api/plan/route", () => ({ GET: (r: Request) => reply(null)(r) }));
vi.mock("@/app/api/step-estimates/route", () => ({ GET: (r: Request) => reply(null)(r) }));
vi.mock("@/app/api/uscis-inquiry/route", () => ({ GET: (r: Request) => reply(null)(r) }));
vi.mock("@/lib/db/homeFigures", () => ({ readHomeFigures: async () => ({ corpus: null, plan: null, employerMoves: null }) }));

const { priorityDateWords, readHomeForChat, roadForChat } = await import("../homeForChat");
type Case = Parameters<typeof roadForChat>[0][number];

const mine = {
  _id: "c1",
  caseType: "green-card",
  caseBasis: "employment",
  caseStatus: "i485",
  progressStatus: "filed",
  employerName: "Acme",
  caseNumber: "G-100-35001-000001",
  i140ReceiptNumber: "LIN3500000001",
  i140ApprovalDate: "2025-05-01",
  i485FilingDate: "2025-06-02",
  i485ReceiptNumber: "LIN3500000002",
  i485FieldOffice: "NYC",
  nvcCaseNumber: "MBA2026123456",
  roadName: "The one for Mum",
} as unknown as Case;
const asylum = { _id: "c2", caseType: "green-card", caseBasis: "asylum", caseStatus: "i485", progressStatus: "filed", i589FilingDate: "2024-01-05", roadShown: true } as unknown as Case;

beforeEach(() => {
  asked.length = 0;
  answers["cases:list"] = [mine];
  answers["caseReceipts:mine"] = { receipts: [{ receipt: "LIN3500000002", form: "I-485", watch: null, caseId: "c1", field: "i485ReceiptNumber" }], followed: [] };
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("the case the assistant reads", () => {
  it("drops what is kept for the person's own pages", () => {
    const r = roadForChat([mine], false);
    if (r.kind !== "case") throw new Error(r.kind);
    for (const f of ["i485FieldOffice", "nvcCaseNumber", "roadName"]) expect(r.main).not.toHaveProperty(f);
    expect(r.detailLeftOut).toBe(true);
  });

  it("answers nothing for a road whose kind is private, and says no other case is the home's", () => {
    expect(roadForChat([asylum], true)).toEqual({ kind: "private" });
  });

  it("reads receipts alone, or nothing, for an account with no case of its own", () => {
    const sample = { ...mine, isSample: true } as Case;
    expect(roadForChat([sample], true)).toEqual({ kind: "receipts" });
    expect(roadForChat([sample], false)).toEqual({ kind: "none" });
  });
});

describe("the priority date it reads", () => {
  const india = { ...mine, ebCategory: "EB-2", countryOfBirth: "IN", eta9089FilingDate: "2026-08-12", i485FilingDate: undefined, i485ReceiptNumber: undefined } as unknown as Case;
  const reading = (finalAction: string, datesForFiling: string) =>
    ({
      line: { set: "employment", category: "EB2", country: "india", months: [{ month: "2027-01", finalAction, datesForFiling }] },
      uscisChart: { month: "2027-01", chart: "Final Action" },
    }) as unknown as Parameters<typeof priorityDateWords>[1];

  it("says the date, the line and both cutoffs, and counts those past the cutoff as ahead too", () => {
    const w = priorityDateWords(india, reading("01MAR14", "15JAN15"), "2026-12-23")!;
    expect(w).toMatchObject({
      yours: "August 12, 2026",
      line: "EB-2 India",
      bulletin: "January 2027",
      finalActionCutoff: "March 1, 2014",
      currentForApproval: false,
      datesForFilingCutoff: "January 15, 2015",
      currentForFiling: false,
    });
    expect(w.whoIsAhead).toBe("Everyone in EB-2 India whose priority date is earlier than August 12, 2026, those after the cutoff included.");
  });

  it("names nobody ahead once the line is current", () => {
    const w = priorityDateWords(india, reading("C", "C"), "2026-12-23")!;
    expect(w).toMatchObject({ finalActionCutoff: "Current (everyone)", currentForApproval: true });
    expect(w).not.toHaveProperty("whoIsAhead");
  });

  it("says which fact is missing instead of a verdict, and nothing at all with no priority date", () => {
    expect(priorityDateWords({ ...india, countryOfBirth: undefined } as Case, reading("C", "C"), "2026-12-23")).toEqual({
      yours: "August 12, 2026",
      missing: expect.stringContaining("country of birth"),
    });
    expect(priorityDateWords(india, null, "2026-12-23")).toMatchObject({ line: "EB-2 India", missing: expect.stringContaining("couldn't be read") });
    expect(priorityDateWords({ ...india, eta9089FilingDate: undefined } as Case, reading("C", "C"), "2026-12-23")).toBeNull();
  });
});

describe("the answer", () => {
  it("gives a request for evidence's own last day, as the letter has it", async () => {
    answers["cases:list"] = [{ ...mine, rfeEntries: [{ id: "r1", form: "I-485", receivedDate: "2090-01-02", responseDueDate: "2090-03-15" }] }];
    const data = (await readHomeForChat("token")).data as { deadlines: string[] };
    expect(data.deadlines).toEqual([expect.stringMatching(/^Answer USCIS's request for evidence on your I-485 by March 15, 2090/)]);
  });

  it("says when no request for evidence is saved, and says nothing about it when one is", async () => {
    answers["cases:list"] = [{ ...mine, rfeEntries: [] }];
    expect((await readHomeForChat("token")).data).toMatchObject({ requestsForEvidence: expect.stringMatching(/^None is saved/) });
    answers["cases:list"] = [{ ...mine, rfeEntries: [{ id: "r1", form: "I-485", receivedDate: "2090-01-02", responseDueDate: "2090-03-15" }] }];
    expect((await readHomeForChat("token")).data).not.toHaveProperty("requestsForEvidence");
  });


  it("is the home's own words, with no number, office or name the person gave, and says what couldn't be read", async () => {
    const out = await readHomeForChat("token");
    const data = out.data as { whereYouAre: string; daysAtThisStep: number };
    expect(data.whereYouAre).toBe("the I-485");
    expect(data.daysAtThisStep).toBeGreaterThan(0);
    const all = JSON.stringify(out);
    for (const secret of ["LIN35", "G-100-", "NYC", "MBA2026", "Mum", "Acme"]) expect(all).not.toContain(secret);
    expect(out.couldNotBeRead).toContain("USCIS's posted times");
    expect(out.note).toMatch(/home page's are the ones to go by/);
    // The office is never sent to a route either.
    expect(asked.join(" ")).not.toContain("NYC");
  });

  it("never answers for a private road, and reads no figures for it", async () => {
    answers["cases:list"] = [asylum];
    const out = await readHomeForChat("token");
    expect(out.data).toBeUndefined();
    expect(JSON.stringify(out)).not.toMatch(/asylum/i);
    expect(asked).toEqual([]);
  });
});
