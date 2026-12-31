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

const { homeWords, permFilingWords, priorityDateWords, readHomeForChat, requestWords, roadForChat, withWhatDecides } = await import("../homeForChat");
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

describe("when the PERM can be filed", () => {
  const recruiting = { _id: "c3", caseType: "green-card", caseBasis: "employment", caseStatus: "recruitment", progressStatus: "working", pwdDeterminationDate: "2026-07-14", pwdExpirationDate: "2027-06-30", sundayAdFirstDate: "2026-08-30", sundayAdSecondDate: "2026-09-13" } as unknown as Case;
  it("is the case page's own answer while it's ahead, and nothing once it's in or on a road without one", () => {
    expect(permFilingWords(recruiting, "2026-12-27")).toBe("Add the job order and the notice of filing to see the day your PERM can be filed. With the days added so far, Feb 26, 2027 is the last day it can be filed.");
    for (const past of [{ ...recruiting, eta9089FilingDate: "2026-12-01" }, mine, { ...recruiting, caseBasis: "family" }, { ...recruiting, ebCategory: "EB-2-NIW" }] as Case[]) expect(permFilingWords(past, "2026-12-27")).toBeNull();
  });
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
    const counted = priorityDateWords(india, reading("01MAR14", "15JAN15"), "2026-12-23", { peopleAhead: { low: 891733, mid: 907432, high: 923131 }, perYear: 3916, fy: 2024 })!;
    expect(counted.whoIsAhead).toContain("included. That's 892,000 to 923,000 people, families counted,");
  });

  it("names nobody ahead once the line is current", () => {
    const w = priorityDateWords(india, reading("C", "C"), "2026-12-23")!;
    expect(w).toMatchObject({ finalActionCutoff: "Current (everyone)", currentForApproval: true });
    expect(w.whoIsAhead).toMatch(/^Nobody: August 12, 2026 is current/);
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

describe("when a filed I-485 will be decided", () => {
  const words = {
    whereYouAre: "the I-485",
    daysAtThisStep: 142,
    whenItShouldEnd: "USCIS's posted time puts it between July 2027 and July 2030.",
    next: [{ step: "Your green card", when: "July 2027 to July 2030", basis: "USCIS's posted time" }],
    placeInLine: [],
    othersLikeYou: { line: "80% of the ones it finished took 11 to 47.5 months or less, by the office.", source: "USCIS" },
    toDoNow: null,
  };
  const pd = { yours: "August 12, 2026", line: "EB-2 India", bulletin: "January 2027", finalActionCutoff: "March 1, 2014", currentForApproval: false };
  const filed = mine;

  it("opens with the priority date and its cutoff, and holds back every general time, while the date isn't current", () => {
    const w = withWhatDecides(words, filed, pd);
    expect(Object.keys(w)[0]).toBe("whatDecidesThisCaseNext");
    expect(w.whatDecidesThisCaseNext).toMatch(/^What decides this case next: its priority date\. .*August 12, 2026.*March 1, 2014/);
    expect(JSON.stringify(w)).not.toMatch(/47\.5|2030|80%/);
  });

  it("says USCIS's own review once the date is current, with the home's window kept", () => {
    const w = withWhatDecides(words, filed, { ...pd, currentForApproval: true });
    expect(w.whatDecidesThisCaseNext).toMatch(/^What decides this case next: USCIS's review of the I-485\. .*is current.*July 2027/);
    expect(w).toMatchObject(words);
  });

  it("never puts an immediate relative of a US citizen behind a priority date, saved or not", () => {
    const spouse = { ...mine, caseBasis: "family", familyCategory: "IR" } as unknown as Case;
    for (const p of [null, { yours: "August 12, 2026", missing: "no line" }]) {
      const w = withWhatDecides(words, spouse, p);
      expect(w.whatDecidesThisCaseNext).toMatch(/^What decides this case next: USCIS's review of the I-485\. An immediate relative of a US citizen doesn't wait for a priority date\./);
      expect(w).toMatchObject(words);
    }
    expect(priorityDateWords({ ...spouse, i130FilingDate: "2025-03-01" } as unknown as Case, null, "2026-12-23")).toBeNull();
    const sibling = { ...spouse, familyCategory: "F4" } as unknown as Case;
    expect(withWhatDecides(words, sibling, null).whatDecidesThisCaseNext).toMatch(/its priority date\./);
  });

  it("says which fact is missing when the date or its line can't be read, never a posted time in its place", () => {
    for (const p of [null, { yours: "August 12, 2026", missing: "The visa bulletin couldn't be read just now." }]) {
      const w = withWhatDecides(words, filed, p);
      expect(w.whatDecidesThisCaseNext).toMatch(p ? /couldn't be read just now/ : /no priority date is saved/);
      expect(JSON.stringify(w)).not.toMatch(/47\.5|2030|80%/);
    }
  });

  it("names the step they're at before the I-485 is filed, with that step's own window or none", () => {
    const early = { ...mine, i485FilingDate: undefined, i485ReceiptNumber: undefined } as unknown as Case;
    const at = (whenItShouldEnd: string | null) => withWhatDecides({ ...words, whereYouAre: "DOL's review", whenItShouldEnd }, early, pd).whatDecidesThisCaseNext;
    expect(at("Likely decided by March 2027.")).toBe("What decides this case next: DOL's review. Likely decided by March 2027.");
    expect(at(null)).toBe("What decides this case next: DOL's review. No honest date can be given for it yet.");
  });
});

describe("the answer", () => {
  it("gives a request for evidence's own last day, as the letter has it", async () => {
    answers["cases:list"] = [{ ...mine, rfeEntries: [{ id: "r1", form: "I-485", receivedDate: "2090-01-02", responseDueDate: "2090-03-15" }] }];
    const data = (await readHomeForChat("token")).data as { deadlines: string[] };
    expect(data.deadlines).toEqual([expect.stringMatching(/^Answer USCIS's request for evidence on your I-485 by March 15, 2090/)]);
  });

  it("says first whether the case holds a request for evidence, and its own last day when it does", async () => {
    const first = async (rfeEntries: unknown[]) => {
      answers["cases:list"] = [{ ...mine, rfeEntries }];
      return (await readHomeForChat("token")).data as { requestForEvidence: string };
    };
    expect((await first([])).requestForEvidence).toMatch(/^No request for evidence was typed on this case\. One seen in a saved copy of their USCIS account isn.t read here/);
    const open = await first([{ id: "r1", form: "I-485", receivedDate: "2090-01-02", responseDueDate: "2090-03-15" }]);
    expect(open.requestForEvidence).toMatch(/^Request for evidence on file: your I-485, answer by March 15, 2090, in /);
    const petition = await first([{ id: "r1", form: "I-140", responseDueDate: "2090-03-15" }]);
    expect(petition.requestForEvidence).toMatch(/^Request for evidence on file: your I-140, answer by March 15, 2090/);
    expect(open.requestForEvidence).not.toMatch(/84|No request/);
    // Ahead of everything else in the answer.
    expect(Object.keys(open)[0]).toBe("requestForEvidence");
  });

  it("never calls an answered, late or undated request open, or a saved one missing", () => {
    const say = (e: object) => requestWords({ ...mine, rfeEntries: [e] } as Case, "2026-12-23");
    expect(say({ responseDueDate: "2026-12-01", responseSubmittedDate: "2026-11-20" })).toMatch(/answered on November 20, 2026/);
    expect(say({ responseDueDate: "2026-12-01" })).toMatch(/December 1, 2026.*passed/);
    expect(say({ receivedDate: "2026-12-01" })).toMatch(/last day isn't saved/);
    expect(say({ responseDueDate: "2026-12-23" })).toMatch(/by December 23, 2026, today/);
    // One answered, one still open: the open one is the answer.
    const two = requestWords({ ...mine, rfeEntries: [{ responseDueDate: "2026-06-01", responseSubmittedDate: "2026-05-20" }, { form: "I-485", responseDueDate: "2027-01-11" }] } as Case, "2026-12-23");
    expect(two).toMatch(/your I-485, answer by January 11, 2027/);
    for (const e of [{ responseDueDate: "2026-12-01" }, { receivedDate: "2026-12-01" }]) expect(say(e)).not.toMatch(/^No request/);
    // Its form's decision ended it, answered or not (convex/lib/perm/openRequests.ts).
    const ended = say({ form: "I-140", receivedDate: "2025-04-01", responseDueDate: "2027-01-11" });
    expect(ended).toBe("This case holds a request with no answer saved, and nothing is due on it: USCIS has decided that form since.");
    // The person's own I-539 keeps its request apart from the case's.
    const i539 = (e: object[]) => requestWords({ ...mine, rfeEntries: e, i539RfeDueDate: "2027-01-20" } as Case, "2026-12-23");
    expect(i539([])).toMatch(/^Request for evidence on file: your I-539, answer by January 20, 2027/);
    expect(i539([{ form: "I-485", responseDueDate: "2027-01-11" }])).toMatch(/your I-485, answer by January 11, 2027/);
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

describe("where the assistant says the case is", () => {
  const at = (now: Parameters<typeof homeWords>[0]["now"]) => homeWords({ now, next: [], numbers: [], road: [], peers: null, alerts: [], firstName: null, doNow: null } as never).whereYouAre;

  it("says a stopped case stopped, and never guesses a step it can't see", () => {
    expect(at({ stepName: "the I-140", days: 12 })).toBe("the I-140");
    expect(at({ stepName: "the I-140", days: null, stopped: true })).toBe("the case stopped at the I-140");
    expect(at({ stepName: null, days: null })).toMatch(/^not known/);
  });
});
