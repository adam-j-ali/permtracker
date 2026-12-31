import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/sentry", () => ({ captureError: vi.fn() }));
const getStepPlaces = vi.fn();
const getOfficeSummary = vi.fn();
vi.mock("@/lib/db/reportedSummary", () => ({ getStepPlaces, getOfficeSummary, getOfficeFamilySummary: getOfficeSummary }));
const readStepTimes = vi.fn();
const readUscisProcessingTimes = vi.fn();
vi.mock("../figureReads", () => ({
  readStepTimes,
  readUscisProcessingTimes,
  formName: (s: string) => (/^[a-z]+-?\d+$/i.test(s) ? s.toUpperCase().replace(/^([A-Z]+)(\d)/, "$1-$2") : null),
}));

const { findPlace, readTimesAtPlace } = await import("../placeAnswer");
const row = (kind: string, code: string, n: number, median: number | null) => ({ kind, code, n, median, p90: median, windowDays: median === null ? null : 183 });
const NONE = { ok: false, status: 404, code: "not_found", message: "nothing there" };
const answer = async (ask: Parameters<typeof readTimesAtPlace>[0]) => {
  const r = await readTimesAtPlace(ask);
  if (!r.ok) throw new Error(r.message);
  return r;
};

beforeEach(() => {
  getOfficeSummary.mockReset().mockResolvedValue({ interviews: { answered: 9, waived: 3 } });
  getStepPlaces.mockReset().mockResolvedValue({
    today: "2026-12-23",
    employment: [
      { id: "i485-gc", label: "I-485 filed to green card", places: [row("office", "SFR", 47, 202)] },
      { id: "i485-ap", label: "I-485 filed to advance parole", places: [row("office", "SFR", 3, null)] },
      { id: "i140-regular", label: "I-140 without premium", places: [row("office", "SFR", 9, 90), row("center", "TSC", 19, 63)] },
      { id: "nvc-interview", label: "NVC to interview", places: [row("post", "mumbai", 9, 80)] },
    ],
    family: [{ id: "i485-gc", label: "I-485 filed to green card", places: [row("office", "SFR", 6, 300)] }],
  });
  readStepTimes.mockReset().mockResolvedValue(NONE);
  readUscisProcessingTimes.mockReset().mockResolvedValue(NONE);
});

describe("the place a person names", () => {
  it.each([
    ["San Francisco", "SFR"],
    ["the san francisco field office", "SFR"],
    ["sfr", "SFR"],
    ["Texas Service Center", "SSC"],
    ["TSC", "SSC"],
    ["Portland, Oregon", "POO"],
  ])("%s", (typed, code) => {
    expect(findPlace(typed, null)).toMatchObject({ office: { code } });
  });

  it("asks which when a name is two places, and takes a consulate when told it's one", () => {
    expect(findPlace("Portland", null)).toMatchObject({ choices: [expect.stringContaining("Maine"), expect.stringContaining("Oregon")] });
    expect(findPlace("the US consulate in Mumbai", null)).toMatchObject({ post: "mumbai" });
    expect(findPlace("the US embassy in Kuwait", null)).toMatchObject({ post: "kuwait-city" });
    expect(findPlace("San Jose", null)).toHaveProperty("choices");
    expect(findPlace("San Jose", "I-485")).toHaveProperty("office");
    expect(findPlace("the San Jose field office", null)).toHaveProperty("office");
    expect(findPlace("Hyderabad", null)).toEqual({ post: "hyderabad" });
    expect(findPlace("Mongolia", null)).toEqual({ post: "ulaanbaatar" });
    expect(findPlace("the embassy in India", null)).toEqual({ choices: expect.arrayContaining(["the consulate in Mumbai", "the consulate in Hyderabad"]) });
    expect(findPlace("Mexico", null)).toEqual({ choices: expect.not.arrayContaining([expect.stringContaining("office")]) });
    expect(findPlace("Atlantis", null)).toBeNull();
    expect(findPlace("the office", null)).toBeNull();
  });
});

describe("how long at one place", () => {
  it("keeps to the form's steps, with a thin step named by its count, and says which sources have nothing", async () => {
    const r = await answer({ place: "San Francisco", form: "I-485" });
    expect(r.data).toMatchObject({
      place: "the San Francisco field office",
      reported: { cases: "employment-based", timed: [{ step: "I-485 filed to green card", people: 47, middleDays: 202 }], tooFewToTime: [{ step: "I-485 filed to advance parole", people: 3 }] },
      nothingFrom: ["USCIS's posted times", "our receipt sample"],
      unreadable: [],
    });
    expect(r.meta.url).toContain("/i485-by-field-office/san-francisco");
  });

  it("reads family-based reports for a family case, never the others", async () => {
    expect((await answer({ place: "SFR", form: "I-485", basis: "family" })).data.reported).toMatchObject({ cases: "family-based", timed: [{ people: 6 }] });
  });

  it("asks each source under every code it may use for a center", async () => {
    readUscisProcessingTimes.mockImplementation(async ({ office }: { office: string }) =>
      office === "TSC"
        ? { ok: true, data: { times: [{ form: "I-140", label: "EB-2", months: 8, asPrinted: "8 Months", inquiryFrom: null, history: [] }] }, meta: { source: "USCIS", asOf: "2026-12-20", url: "x" } }
        : NONE,
    );
    const r = await answer({ place: "Texas Service Center", form: "I-140" });
    expect(r.data).toMatchObject({ reported: { timed: [{ people: 19 }] }, uscisPosted: { times: [{ form: "I-140", months: 8 }] } });
    expect(JSON.stringify(r.data)).not.toContain("history");
  });

  it("adds the times USCIS posts for every field office together, named as that", async () => {
    const time = (label: string, months: number) => ({ ok: true, data: { times: [{ form: "I-485", label, months, asPrinted: null, inquiryFrom: null }] }, meta: { source: "USCIS", asOf: "2026-12-15", url: "x" } });
    readUscisProcessingTimes.mockImplementation(async ({ office }: { office: string }) => (office === "FOD" ? time("Employment-based", 11) : office === "SFR" ? time("Family-based", 24) : NONE));
    const r = await answer({ place: "SFR", form: "I-485" });
    expect(r.data.uscisPosted).toMatchObject({ times: [{ for: "Family-based", at: "this office alone", months: 24 }, { for: "Employment-based", at: "every field office together", months: 11 }] });
  });

  it("names a source that couldn't be read, and fails when none could", async () => {
    readStepTimes.mockRejectedValue(new Error("busy"));
    expect((await answer({ place: "SFR", form: "I-485" })).data).toMatchObject({ unreadable: ["our receipt sample"], nothingFrom: ["USCIS's posted times"] });
    getStepPlaces.mockRejectedValue(new Error("busy"));
    readUscisProcessingTimes.mockRejectedValue(new Error("busy"));
    await expect(readTimesAtPlace({ place: "SFR" })).rejects.toThrow("nothing could be read");
  });

  it("answers a consulate from its own steps", async () => {
    const r = await answer({ place: "consulate in Mumbai" });
    expect(r.data).toMatchObject({ place: "the consulate in Mumbai", reported: { cases: "every visa category together", timed: [{ people: 9 }] }, nothingFrom: [] });
    expect(readStepTimes).not.toHaveBeenCalled();
  });
});
