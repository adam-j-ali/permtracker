import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/sentry", () => ({ captureError: vi.fn() }));

const reads = {
  readAccountUpdates: vi.fn(),
  readCourt: vi.fn(),
  readCourts: vi.fn(),
  readJudge: vi.fn(),
  readJudges: vi.fn(),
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

const ok = (data: object) => ({ ok: true as const, data, meta: { source: "S", asOf: "2026-12-30", url: "https://permtracker.app/x" } });
const { accountUpdates, asTables, bulletin, courts, forModel, processingTimes, sampleStepWords } = await import("../record-reads");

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
    expect(ours?.peoplesOwnReports.says[0]).toBe("I-140 without premium: half within 230 days, the middle half between 180 and 300 (200 people, the last 365 days).");
    const one = await processingTimes({ form: "I-140", office: "SCD" });
    expect(one.ok && "ours" in one.data).toBe(false);
    // The premium clock comes with its unit: a model left to its memory called business days calendar days.
    expect(r.ok && (r.data.premiumProcessing as string[]).map((w) => w.match(/within (\d+ \w+ days)/)?.[1])).toEqual(["15 business days", "45 business days"]);
  });

  it("names the posted months as 8 in 10, never a bare number of months", async () => {
    reads.readUscisProcessingTimes.mockResolvedValue(ok({ form: null, times: [{ label: "Family", months: 11, asPrinted: "11 Months" }] }));
    const r = await processingTimes({});
    expect(r.ok && r.data.times).toEqual([{ label: "Family", monthsToDecide8In10: 11, asPrinted: "11 Months" }]);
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

describe("a place in line beside the bulletin", () => {
  it("says a current date has nobody ahead, and a count as an estimate", async () => {
    readLine.mockResolvedValue({ kind: "current", bulletinMonth: "2027-01" });
    const ask = { category: "EB-2", country: "India", priorityDate: "2014-02-10" };
    const now = await bulletin(ask);
    expect(JSON.stringify(now)).toContain("Nobody is ahead: February 10, 2014 is current");
    expect(readLine).toHaveBeenCalledWith({ category: "EB2", country: "india", priorityDate: "2014-02-10" });
    readLine.mockResolvedValue({ kind: "estimate", peopleAhead: { low: 100_000, mid: 120_000, high: 150_000 }, supply: { fy: 2024, perYear: 3000 }, awaitingAsOf: "2026-06-30" });
    expect(JSON.stringify(await bulletin({ ...ask, priorityDate: "2020-02-10" }))).toMatch(/are ahead of February 10, 2020/);
    expect(JSON.stringify(await bulletin({ ...ask, category: "EB-5" }))).toContain("counted for EB-2, EB-3 and other workers alone");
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
