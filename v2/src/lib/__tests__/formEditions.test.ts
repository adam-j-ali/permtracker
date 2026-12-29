import { describe, expect, it } from "vitest";

import { editionNow, editionState, editionVerdict, readEditionDate, type EditionEntry, type EditionsDoc } from "@/lib/formEditions";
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

describe("whether USCIS takes the edition somebody holds", () => {
  const state = (over: Partial<EditionEntry> = {}, t = typed()) => editionState("N-400", t, doc("N-400", over))!;
  const say = (held: string, today: string, s = state()) => {
    const v = editionVerdict(held, s, today);
    return `${v.head} ${v.body}`;
  };

  it("says yes to the newest edition, and yes for now to a listed older one up to the day before", () => {
    expect(say("01/30/26", "2026-12-25")).toBe("Yes. USCIS takes the 01/30/26 edition.");
    expect(say("01/20/25", "2027-01-18")).toBe("Yes, for now. USCIS takes the 01/20/25 edition until January 18, 2027. From January 19, 2027 it takes only 01/30/26. If you're mailing it, look on the form's page at USCIS for whether it goes by the postmark or the day it arrives.");
    expect(say("01/20/25", "2027-01-19")).toBe("No. USCIS takes only the 01/30/26 edition from January 19, 2027.");
    expect(say("01/20/25", "2027-01-20")).toBe("No. USCIS takes only the 01/30/26 edition from January 19, 2027.");
    // The line on a form's page stops after 60 days; the answer doesn't, while that edition is the newest.
    expect(say("01/30/26", "2027-06-01")).toBe("Yes. USCIS takes the 01/30/26 edition.");
    expect(say("01/20/25", "2027-06-01")).toMatch(/^No\./);
  });

  it("takes USCIS's words for every earlier edition", () => {
    expect(say("02/04/19", "2026-12-25", state({ until: [], until_prior: true }))).toMatch(/^Yes, for now\./);
    expect(say("02/04/19", "2027-01-19", state({ until: [], until_prior: true }))).toMatch(/^No\./);
  });

  it("never says yes or no to an older edition USCIS's words don't name", () => {
    expect(say("02/04/19", "2026-12-25")).toBe("We can't tell. USCIS names only 01/20/25 and 01/30/26 as editions it takes before January 19, 2027.");
    expect(say("02/04/19", "2026-12-25", state({ until: [] }))).toMatch(/^We can't tell\./);
    expect(say("01/20/25", "2027-01-20", state({ only_from: null, until: [] }))).toBe("We can't tell. The newest edition is 01/30/26. USCIS's page says which older ones it still takes.");
    expect(say("01/20/25", "2027-01-20", state({ only_from: null, until: [], unread: true }))).toMatch(/^We can't tell\./);
  });

  it("holds back on a date newer than any read, and on a note it couldn't read", () => {
    expect(say("03/01/27", "2026-12-25")).toMatch(/^We can't tell\. 03\/01\/27 is newer/);
    expect(say("01/30/26", "2026-12-25", state({ only_from: null, unread: true }))).toMatch(/^We can't tell\./);
    expect(say("01/20/25", "2026-12-25", state({ edition: null, only_from: null, unread: true }))).toMatch(/^We can't tell\./);
    // The form's own page, read after the note, printed it.
    expect(say("01/30/26", "2026-12-25", editionState("N-400", typed({ printed: "01/30/26", read: "2026-12-29" }), doc("N-400", { only_from: null, unread: true }))!)).toMatch(/^Yes\./);
  });

  it("answers for a form known only from USCIS's list, or only from its own page", () => {
    expect(say("01/30/26", "2026-12-25", editionState("G-884", undefined, doc("G-884"))!)).toMatch(/^Yes\./);
    expect(editionState("G-884", undefined, null)).toBeNull();
    expect(say("01/20/25", "2026-12-25", editionState("N-400", typed(), null)!)).toMatch(/^Yes\./);
  });

  it("reads a date however it's typed, and nothing that isn't one", () => {
    expect(["4/1/24", "04/01/2024", "04-01-24", "040124", " 4.1.24 "].map(readEditionDate)).toEqual(Array(5).fill("04/01/24"));
    expect(["", "04/24", "13/01/24", "02/30/24", "edition"].map(readEditionDate)).toEqual(Array(5).fill(null));
  });
});
