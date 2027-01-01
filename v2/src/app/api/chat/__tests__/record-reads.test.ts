import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/sentry", () => ({ captureError: vi.fn() }));

const reads = {
  readAccountUpdates: vi.fn(),
  readUscisDecisions: vi.fn(),
  readUscisI140: vi.fn(),
  readCourt: vi.fn(),
  readCourts: vi.fn(),
  readJudge: vi.fn(),
  readJudges: vi.fn(),
  readN400Offices: vi.fn(),
  readStepTimes: vi.fn(),
  readTimelines: vi.fn(),
  readUscisProcessingTimes: vi.fn(),
};
vi.mock("@/lib/api/figureReads", () => ({ ...reads, formName: (form: string) => form || null }));
const readTimesAtPlace = vi.fn();
vi.mock("@/lib/api/placeAnswer", () => ({ readTimesAtPlace: (...a: unknown[]) => readTimesAtPlace(...a) }));
vi.mock("@/lib/api/reads", () => ({ readBulletin: vi.fn(async () => ok({ month: "2027-01" })) }));
const readLine = vi.fn();
vi.mock("@/lib/greenCard/lineAhead", async () => ({ ...(await vi.importActual<object>("@/lib/greenCard/lineAhead")), readLine: (...a: unknown[]) => readLine(...a) }));
vi.mock("@/lib/db/greenCardLine", () => ({ getLineSnapshot: vi.fn() }));
const readBulletinLine = vi.fn();
vi.mock("@/lib/greenCard/lineStanding", async () => ({ ...(await vi.importActual<object>("@/lib/greenCard/lineStanding")), readBulletinLine: (...a: unknown[]) => readBulletinLine(...a) }));
const getVisaWaits = vi.fn();
vi.mock("@/lib/db/visaWaits", () => ({ getVisaWaits: () => getVisaWaits() }));

const ok = (data: object) => ({ ok: true as const, data, meta: { source: "S", asOf: "2026-12-30", url: "https://permtracker.app/x" } });
const { accountUpdates, asTables, bulletin, bulletinRow, citizenshipWaits, consulates, courts, forModel, processingTimes, sampleStepWords, stepTimesNamed, uscisFigures } = await import("../record-reads");

beforeEach(() => Object.values(reads).forEach((f) => f.mockReset()));

const step = { from: "received", fromLabel: "Received", to: "decided", toLabel: "A decision", entered: 4701, reached: 1023, p25Days: 19, medianDays: null, p75Days: null };

describe("a step of our receipt sample in words", () => {
  it("never lets a quarter's time read as the middle", () => {
    expect(sampleStepWords(step, 33)).toBe("Received to a decision: no usual time yet, because fewer than half have got there in the 33 days watched (4,701 receipts followed, 1,023 there so far). Only the quickest quarter took 19 days or fewer.");
    expect(sampleStepWords({ ...step, medianDays: 40 }, 33)).toContain("about half within 40 days");
    expect(sampleStepWords({ ...step, p25Days: null }, 33)).toBeNull();
  });
});

describe("USCIS's posted time with ours beside it", () => {
  it("brings the receipt sample and people's reports for a form as a whole, and neither for one office", async () => {
    reads.readUscisProcessingTimes.mockResolvedValue(ok({ form: "I-140", times: [] }));
    reads.readStepTimes.mockResolvedValue(ok({ watchingDays: 33, steps: [step, { ...step, to: "card" }] }));
    reads.readTimelines.mockResolvedValue(ok({ steps: [{ id: "i140-regular", label: "I-140 without premium", cases: 200, medianDays: 230, p25Days: 180, p75Days: 300, windowDays: 365, allTime: false }] }));
    const r = await processingTimes({ form: "I-140" });
    const ours = r.ok ? (r.data.ours as { ourReceiptSample: { says: string[] }; peoplesOwnReports: { says: string[] } }) : null;
    expect(ours?.ourReceiptSample.says).toHaveLength(1);
    expect(ours?.peoplesOwnReports.says[0]).toBe("I-140 without premium over the last 365 days: Half of the 200 people who finished waited 230 days or less, typically 180 to 300 days.");
    const one = await processingTimes({ form: "I-140", office: "SCD" });
    expect(one.ok && "ours" in one.data).toBe(false);
    // The premium clock comes with its unit: a model left to its memory called business days calendar days.
    expect(r.ok && (r.data.premiumProcessing as string[]).map((w) => w.match(/within (\d+ \w+ days)/)?.[1])).toEqual(["15 business days", "45 business days"]);
  });

  it("names the posted months as 8 in 10, never a bare number of months", async () => {
    reads.readUscisProcessingTimes.mockResolvedValue(ok({ form: null, times: [{ label: "Family", months: 11, asPrinted: "11 Months" }] }));
    const r = await processingTimes({});
    expect(r.ok && r.data.times).toEqual([{ label: "Family", uscisPostedTime: "8 in 10 decided within 11 months" }]);
  });

  it("answers for one service center as a place, since USCIS posts none for it alone", async () => {
    reads.readUscisProcessingTimes.mockResolvedValue({ ok: false, status: 404, code: "not_found", message: "none" });
    readTimesAtPlace.mockResolvedValue(ok({ place: "Nebraska Service Center" }));
    const r = await processingTimes({ form: "I-140", office: "NSC" });
    expect(r.ok && r.data.place).toBe("Nebraska Service Center");
    // Texas goes by TSC in people's reports and SSC on USCIS's list.
    expect((await processingTimes({ form: "I-140", office: "TSC" })).ok).toBe(true);
    const field = await processingTimes({ form: "I-140", office: "SFR" });
    expect(field.ok).toBe(false);
  });
});

describe("a date said in the chat against the bulletin", () => {
  const reading = (finalAction: string, datesForFiling: string) => ({ line: { set: "employment", category: "EB2", country: "india", months: [{ month: "2027-01", finalAction, datesForFiling }] }, uscisChart: null, uscisCharts: [] });
  const ask = { category: "EB-2", country: "India", priorityDate: "2014-06-01" };

  it("never calls a date current on the filing chart alone current for approval, and gives the line tool's own range", async () => {
    readBulletinLine.mockResolvedValue(reading("01MAR14", "15JAN15"));
    readLine.mockResolvedValue({
      kind: "estimate", bulletinMonth: "2027-01", peopleAhead: { low: 38_000, mid: 42_000, high: 47_000 }, supply: { fy: 2024, perYear: 4000 }, awaitingAsOf: "2026-09",
      check: { scaled: { low: 13_000, high: 16_000 } },
    });
    const r = await bulletin(ask);
    const place = r.ok ? (r.data.placeInLine as Record<string, string>) : {};
    expect(place).toMatchObject({ currentForApproval: false, currentForFiling: true });
    expect(place.whoIsAhead).toContain("13,000 to 47,000 people");
    expect(place.whenApproval).toMatch(/^About 3\.\d to 12 years/);
    expect(place.basis).toContain("September 2026");
    expect(readLine).toHaveBeenCalledWith({ category: "EB2", country: "india", priorityDate: "2014-06-01" });
  });

  it("says nobody is ahead of a date that's current", async () => {
    readBulletinLine.mockResolvedValue(reading("01MAR14", "15JAN15"));
    readLine.mockResolvedValue({ kind: "current", bulletinMonth: "2027-01" });
    expect(JSON.stringify(await bulletin({ ...ask, priorityDate: "2014-02-10" }))).toContain("Nobody: February 10, 2014 is current");
  });

  it("knows the bulletin's rows by the names people use, and says when one isn't a row", async () => {
    expect(["EB-2", "NIW", "EB2-NIW", "EB-1A", "EB-3 other workers", "f2a", "EB-5"].map(bulletinRow)).toEqual(["EB2", "EB2", "EB2", "EB1", "EW3", "F2A", "EB5"]);
    expect(JSON.stringify(await bulletin({ ...ask, category: "IR-5" }))).toContain("isn't one of the visa bulletin's categories");
  });
});

describe("figures that come with an answer so none is made up", () => {
  it("brings each step's time beside a guide, for the forms the question names", async () => {
    reads.readStepTimes.mockResolvedValue(ok({ watchingDays: 35, steps: [{ ...step, to: "bio", toLabel: "Biometrics", medianDays: 12 }, step] }));
    reads.readTimelines.mockResolvedValue(ok({ steps: [{ id: "i485-bio", label: "I-485 filed to biometrics", cases: 797, medianDays: 31, p25Days: 25, p75Days: 48, windowDays: 365, allTime: false }] }));
    const [found] = (await stepTimesNamed("what happens after biometrics on an I-485"))!;
    expect(JSON.stringify(found)).toContain("waited 31 days or less");
    // A step with no middle yet is left out, never given as a time.
    expect((found!.ourReceiptSample as { says: string[] }).says).toHaveLength(1);
    expect((await stepTimesNamed("when does the physical card come after approval"))!.map((f) => f.form)).toEqual(["I-485"]);
    expect(await stepTimesNamed("can I travel")).toBeNull();
  });

  it("sends each N-400 step's time with an office's answer, named as the whole country's", async () => {
    reads.readN400Offices.mockResolvedValue(ok({ office: "Houston" }));
    reads.readStepTimes.mockResolvedValue(ok({ watchingDays: 35, steps: [{ ...step, to: "interview", toLabel: "Interview", medianDays: 21 }] }));
    reads.readTimelines.mockResolvedValue(ok({ steps: [] }));
    const r = await citizenshipWaits({ office: "Houston" });
    expect(r.ok && r.data).toMatchObject({ office: "Houston", howLongEachStepTook: { covers: "The whole country, no one office.", form: "N-400" } });
  });

  it("keeps the I-140's categories beside a count asked over a time", async () => {
    reads.readUscisDecisions.mockResolvedValue(ok({ decided: 9 }));
    reads.readUscisI140.mockResolvedValue(ok({ quarter: { subtypes: [{ code: "NIW", approved: 3714, denied: 4727 }] } }));
    reads.readTimelines.mockResolvedValue(ok({ i140: [] }));
    const r = await uscisFigures({ form: "I-140", time: "12" });
    expect(r.ok && r.data).toMatchObject({ decided: 9, newestQuarterByCategory: { subtypes: [{ code: "NIW" }] }, evidenceRequests: { says: expect.stringContaining("No figure") } });
  });

  it("gives the I-140's denied share, and people's evidence requests only where enough were asked", async () => {
    reads.readUscisI140.mockResolvedValue(ok({ quarter: { subtypes: [{ code: "NIW", approved: 3714, denied: 4727 }] } }));
    reads.readTimelines.mockResolvedValue(ok({ i140: [{ category: "EB-2 NIW", premium: "after filing", rfeShare: 0.66, rfeOf: 68, windowDays: 183 }, { category: "EB-3", premium: "yes", rfeShare: null, rfeOf: 1, windowDays: 183 }] }));
    const r = await uscisFigures({ form: "I-140" });
    expect(r.ok && (r.data.quarter as { subtypes: { deniedShare: number }[] }).subtypes[0]!.deniedShare).toBeCloseTo(0.56, 2);
    expect(r.ok && (r.data.evidenceRequests as { says: string[] }).says).toEqual(["EB-2 NIW, premium added later: 66% of the 68 people's cases decided in 183 days got an RFE or a notice of intent to deny."]);
  });

  it("names the consulates with the soonest interview for a kind of visa", async () => {
    const cell = (post: string, days: number, waitText: string) => ({ post, visaClass: "H,L,O,P,Q", measure: "next", waitText, kind: "value", amount: days / 30, unit: "month", bound: null, days });
    getVisaWaits.mockResolvedValue({ readings: ["2026-12-18"], newest: [cell("Dubai", 135, "4.5 Months"), cell("Dhaka", 30, "1 Month"), cell("Accra", 30, "1 Month")], history: [] });
    const r = await consulates({ interviewFor: "work" });
    expect(r.ok && r.data.shortest).toBe("1 month at 2 consulates, among them Accra, Dhaka.");
    expect(r.ok && r.data.whereMostPeopleAsk).toEqual(["Dhaka: 1 month"]);
  });
});

describe("account updates asked for several ways at once", () => {
  it("answers by the narrowest group with figures, and names what it wasn't narrowed by", async () => {
    reads.readAccountUpdates.mockImplementation(async (ask: Record<string, string>) => ok({ figures: ask.office ? null : { floor: 5 }, group: ask }));
    const r = await accountUpdates({ office: "SFR", category: "eb2", country: "India", form: "I-485" });
    expect(r.ok && r.data.group).toEqual({ category: "eb2" });
    expect(r.ok && r.data.countedBy).toBe("category alone. Not narrowed by office or country or form: say so.");
  });
});

describe("a court by its city", () => {
  it("answers a name a few courts share with each one's figures", async () => {
    const city = { city: "New York", state: "NY" };
    reads.readCourts.mockResolvedValue(ok({ courts: [{ slug: "nyc", name: "New York City, New York", ...city }, { slug: "varick", name: "New York Varick", ...city }] }));
    reads.readCourt.mockImplementation(async (slug: string) => ok({ asOf: "2026-12-01", fiscalYear: 2026, name: slug, asylum: { decided: 10, granted: 1 }, everyCourt: { pending: 5 } }));
    const r = await courts({ court: "New York" });
    expect(r.ok && r.data.courts).toEqual([{ name: "nyc", asylum: { decided: 10, granted: 1 } }, { name: "varick", asylum: { decided: 10, granted: 1 } }]);
    expect(r.ok && r.data.everyCourt).toEqual({ pending: 5 });
  });

  it("lists its judges by share, highest first, with no share said for too few decisions", async () => {
    reads.readCourts.mockResolvedValue(ok({ courts: [{ slug: "miami-florida", name: "Miami, Florida", city: "Miami", state: "FL" }, { slug: "krome", name: "Krome (Miami), Florida", city: "Miami Krome", state: "FL" }] }));
    const j = (name: string, reliefOrProtectionShare: number | null) => ({ slug: name, name, decisions: 900, removedShare: 0.9, reliefOrProtectionShare });
    reads.readJudges.mockResolvedValue(ok({ asOf: "2026-11-30", judges: [j("A", 0.0321), j("B", null), j("C", 0.0335)] }));
    const r = await courts({ judgesAt: "Miami" });
    expect(reads.readJudges).toHaveBeenCalledWith("miami-florida");
    expect(r.ok && (r.data.judges as { name: string }[]).map((x) => x.name)).toEqual(["C", "A", "B"]);
  });
});

describe("an answer cut to a model's size", () => {
  it("writes a list as rows under one header and loses nothing", () => {
    const rows = Array.from({ length: 8 }, (_, i) => ({ form: "I-485", office: `O${i}`, months: i, history: null, approvedShare: 0.5 }));
    expect(asTables({ times: rows })).toEqual({ times: { everyRow: { form: "I-485", approvedShare: "50%" }, columns: "office | months", rows: rows.map((r) => `${r.office} | ${r.months}`) } });
    expect(asTables({ times: rows.slice(0, 3) })).toEqual({ times: rows.slice(0, 3) });
    // A share the counts don't reach is never said as a clean 100% or 0%.
    const near = rows.map((r, i) => ({ ...r, approvedShare: i ? 0.997 : 0.0004 }));
    expect((asTables(near) as { rows: string[] }).rows.slice(0, 2)).toEqual(["O0 | 0 | under 0.1%", "O1 | 1 | over 99%"]);
  });

  it("says which list it cut", () => {
    const long = { months: Array.from({ length: 900 }, (_, i) => ({ month: `${2000 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`, words: `${i} `.repeat(20) })) };
    expect(forModel(long, "https://permtracker.app/x").shortened).toMatch(/months: \d+ of 900, the newest/);
  });
});
