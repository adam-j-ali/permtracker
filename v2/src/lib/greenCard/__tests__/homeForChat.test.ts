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

const { readHomeForChat, roadForChat } = await import("../homeForChat");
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

describe("the answer", () => {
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
