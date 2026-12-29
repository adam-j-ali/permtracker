import { describe, expect, it } from "vitest";

import { editionNow, type EditionEntry, type EditionsDoc } from "@/lib/formEditions";
import { easternDay } from "@/lib/time";
import { FORM_FACTS } from "@/lib/uscisFormFacts";

const entry = (over: Partial<EditionEntry>): EditionEntry => ({
  title: "", href: "", day: "2026-12-17", edition: "01/30/26", only_from: "2027-01-19", until: ["01/20/25"], until_prior: false, unread: false, ...over,
});
const doc = (form: string, over: Partial<EditionEntry> = {}, read_on = "2026-12-25"): EditionsDoc => ({ read_on, forms: { [form]: entry(over) } });
const typed = (over: Partial<NonNullable<(typeof FORM_FACTS)[string]["edition"]>> = {}) => ({ printed: "01/20/25", source: "", read: "2026-12-14", ...over });
const line = (today: string, over: Partial<EditionEntry> = {}) => editionNow("N-400", typed(), doc("N-400", over), today)!.line;

const AHEAD = "From January 19, 2027, USCIS takes only the 01/30/26 edition. Until then the 01/20/25 edition also works.";
const ONLY = "USCIS takes only the 01/30/26 edition.";

describe("which edition USCIS takes", () => {
  it("says both the day before, only the new one on the day and the day after", () => {
    expect(line("2027-01-18")).toBe(AHEAD);
    expect(line("2027-01-19")).toBe(ONLY);
    expect(line("2027-01-20")).toBe(ONLY);
  });

  it("changes at midnight Eastern, never at UTC's", () => {
    expect(line(easternDay(Date.parse("2027-01-19T04:59:00Z")))).toBe(AHEAD);
    expect(line(easternDay(Date.parse("2027-01-19T05:00:00Z")))).toBe(ONLY);
  });

  it("goes quiet after 60 days", () => {
    expect(line("2027-03-19")).toBe(ONLY);
    expect(line("2027-03-20")).toBeNull();
    expect(line("2027-03-21")).toBeNull();
  });

  it("names several older editions, and the ones USCIS only calls prior", () => {
    expect(line("2026-12-25", { until: ["07/19/22", "04/01/24"] })).toContain("Until then the 07/19/22 and 04/01/24 editions also work.");
    expect(line("2026-12-25", { until: [], until_prior: true })).toContain("Until then earlier editions also work.");
    expect(line("2026-12-25", { until: [] })).toBe("From January 19, 2027, USCIS takes only the 01/30/26 edition.");
  });

  it("takes USCIS's list over what we typed only when it was posted since", () => {
    const now = (day: string) => editionNow("N-400", typed({ note: "Ours." }), doc("N-400", { day }), "2026-12-25")!;
    expect(now("2026-12-13")).toMatchObject({ printed: "01/20/25", line: null, note: "Ours." });
    expect(now("2026-12-14").printed).toBe("01/30/26");
    expect(now("2026-12-15")).toEqual({ printed: "01/30/26", read: "2026-12-25", line: AHEAD });
  });

  it("prints no day from an entry it couldn't read, and says a new edition is out", () => {
    const now = editionNow("N-400", typed(), doc("N-400", { edition: null, only_from: null, unread: true }), "2026-12-25")!;
    expect(now.printed).toBeNull();
    expect(now.line).toBe("USCIS posted a new edition on December 17, 2026. Its page for the form says which editions it takes.");
  });

  it("keeps the rule read on the form's own page when the list hasn't been read", () => {
    const now = (today: string) => editionNow("N-400", FORM_FACTS["N-400"]!.edition, null, today)!;
    expect(now("2027-01-18").line).toBe(AHEAD);
    expect(now("2027-01-19").line).toBe(ONLY);
    expect(now("2027-01-18").read).toBe(FORM_FACTS["N-400"]!.edition!.read);
  });
});
