import { describe, expect, it } from "vitest";

import { getI140ProcessingTime, PROCESSING_TIMES_AS_OF } from "@/lib/processing-times/i140ProcessingTimes";
import { h1bTimes, h4EadTimes, i140Code, i140Figures, i140ReadIsNewer, i140Series, isCurrent, ownPostedTime, parseUscisPosted, postedByCategory, type UscisPosted } from "@/lib/uscisPosted";

/** USCIS's posted figures take the place of the typed ones only while they're current, code by code. */

const doc = (published: string, e21: number | null, extra: object = {}) =>
  JSON.stringify({
    published,
    postings: ["2026-08-15", "2026-09-26", published],
    longestGapDays: 40,
    project: "https://github.com/jzebedee/uscis",
    newest: [
      { form: "I-140", subtype: "136A-E21", office: "SCD", posted: e21, postedText: e21 === null ? "See notes" : `${e21} Months`, requestDate: "2026-04-19" },
      { form: "I-140", subtype: "136A-E11", office: "SCD", posted: 34, postedText: "34 Months", requestDate: null },
      { form: "I-485", subtype: "131A", office: "FOD", posted: 9.5, postedText: "9.5 Months", requestDate: null },
    ],
    series: [
      { form: "I-140", subtype: "136A-E21", office: "SCD", points: [["2026-08-15", 4], ["2026-09-26", 3.5], [published, 3]] },
      { form: "I-140", subtype: "136A-E31", office: "SCD", points: [["2026-08-15", 4]] },
      { form: "I-140", subtype: "136A-E11", office: "NSC", points: [["2022-03-14", 9], ["2022-04-01", 10]] },
    ],
    ...extra,
  });

const typedE21 = getI140ProcessingTime("EB-2")!.subtypes[0]!.months80;

describe("parseUscisPosted", () => {
  it("reads the doc the loader writes", () => {
    const d = parseUscisPosted(doc("2026-10-19", 2.5))!;
    expect(d.published).toBe("2026-10-19");
    expect(d.newest).toHaveLength(3);
    expect(d.series[0]?.points).toEqual([["2026-08-15", 4], ["2026-09-26", 3.5], ["2026-10-19", 3]]);
  });

  it("refuses a doc with no posting date, and garbage", () => {
    expect(parseUscisPosted(JSON.stringify({ newest: [] }))).toBeNull();
    expect(parseUscisPosted("not json")).toBeNull();
  });
});

/** A day before or after the hand reading's date, "YYYY-MM-DD". */
const dayFrom = (iso: string, days: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const typedOf = (code: string) =>
  (["EB-1", "EB-2", "EB-2-NIW", "EB-3"] as const).flatMap((c) => getI140ProcessingTime(c)?.subtypes ?? []).find((s) => s.code === code)!.months80;

describe("i140Figures", () => {
  it("takes USCIS's newest posting while it's current, with USCIS's date", () => {
    const after = dayFrom(PROCESSING_TIMES_AS_OF, 3);
    const f = i140Figures(parseUscisPosted(doc(after, 2.5)), dayFrom(after, 5));
    expect(f.from).toBe("posted");
    expect(f.asOf).toBe(after);
    expect(f.subtypes.find((s) => s.code === "E21")?.months80).toBe(2.5);
    expect(f.subtypes.find((s) => s.code === "E11")?.months80).toBe(34);
  });

  it("prints the hand reading when it's newer than the posting and a figure differs", () => {
    // Nov 20 2026: USCIS posted new times; the daily copies stopped at the Oct 19 posting.
    const before = dayFrom(PROCESSING_TIMES_AS_OF, -32);
    const d = parseUscisPosted(doc(before, 2.5))!;
    expect(i140ReadIsNewer(d)).toBe(true);
    const f = i140Figures(d, PROCESSING_TIMES_AS_OF);
    expect(f.from).toBe("read");
    expect(f.asOf).toBe(PROCESSING_TIMES_AS_OF);
    expect(f.subtypes.find((s) => s.code === "E11")?.months80).toBe(typedOf("E11"));
  });

  it("goes back to the posting once a copy carries the figures read by hand", () => {
    const before = dayFrom(PROCESSING_TIMES_AS_OF, -1);
    const same = parseUscisPosted(doc(before, typedOf("E21"), {
      newest: [
        { form: "I-140", subtype: "136A-E21", office: "SCD", posted: typedOf("E21"), postedText: "x Months", requestDate: null },
        { form: "I-140", subtype: "136A-E11", office: "SCD", posted: typedOf("E11"), postedText: "x Months", requestDate: null },
      ],
    }))!;
    expect(i140ReadIsNewer(same)).toBe(false);
    expect(i140Figures(same, PROCESSING_TIMES_AS_OF).from).toBe("posted");
  });

  it("keeps the typed figure for a code the posting lacks or prints only a note for", () => {
    const f = i140Figures(parseUscisPosted(doc("2026-10-19", null)), "2026-10-31");
    expect(f.subtypes.find((s) => s.code === "E21")?.months80).toBe(typedE21);
    const typedNiw = getI140ProcessingTime("EB-2-NIW")!.subtypes[0]!.months80;
    expect(f.subtypes.find((s) => s.code === "NIW")?.months80).toBe(typedNiw);
  });

  it("falls back to the typed figures, dated when read, once the posting is past USCIS's longest gap with room", () => {
    const stale = parseUscisPosted(doc("2026-06-01", 2.5))!;
    expect(isCurrent(stale, "2026-10-31")).toBe(false);
    const f = i140Figures(stale, "2026-10-31");
    expect(f.from).toBe("read");
    expect(f.asOf).toBe(PROCESSING_TIMES_AS_OF);
    expect(f.subtypes.find((s) => s.code === "E21")?.months80).toBe(typedE21);
    expect(i140Figures(null, "2026-10-31").from).toBe("read");
  });

  it("never reads another office's line as the I-140's", () => {
    const d = parseUscisPosted(doc("2026-10-19", 2.5))!;
    expect(i140Figures({ ...d, newest: d.newest.map((r) => ({ ...r, office: "NSC" })) }, "2026-10-31").from).toBe("read");
  });
});

describe("i140Series", () => {
  it("draws each subtype at Service Center Operations with two or more postings, in the typed order", () => {
    const s = i140Series(parseUscisPosted(doc("2026-10-19", 2.5)));
    expect(s.map((x) => x.code)).toEqual(["E21"]);
    expect(s[0]?.name).toBe(getI140ProcessingTime("EB-2")!.subtypes[0]!.label);
  });

  it("reads a subtype's code from USCIS's key", () => {
    expect(i140Code("136A-NIW")).toBe("NIW");
    expect(i140Code("136A-E31")).toBe("E31");
  });
});

describe("h4EadTimes: the H-4 work permit's two posted routes", () => {
  const withH4 = (published: string, rows: object[]) =>
    parseUscisPosted(doc(published, 3, { newest: [...(JSON.parse(doc(published, 3)).newest as object[]), ...rows] }));
  const both = [
    { form: "I-765", subtype: "147-539C26", office: "SCD", posted: 6.5, postedText: "6.5 Months", requestDate: null },
    { form: "I-765", subtype: "147-C26", office: "SCD", posted: 17.5, postedText: "17.5 Months", requestDate: null },
  ];

  it("names both routes, filed with the H-4 extension first, in months as USCIS posted them", () => {
    expect(h4EadTimes(withH4("2026-10-19", both), "2026-11-04")).toEqual({
      published: "2026-10-19",
      rows: [
        { key: "with-i539", name: "Filed with the H-4 extension (I-539)", months: 6.5, text: "6.5 months" },
        { key: "alone", name: "Filed on its own", months: 17.5, text: "17.5 months" },
      ],
    });
  });

  it("says nothing when a route is missing, a figure is a note, or the posting has gone stale", () => {
    expect(h4EadTimes(withH4("2026-10-19", both.slice(0, 1)), "2026-11-04")).toBeNull();
    expect(h4EadTimes(withH4("2026-10-19", [both[0]!, { ...both[1]!, posted: null }]), "2026-11-04")).toBeNull();
    expect(h4EadTimes(withH4("2026-06-01", both), "2026-11-04")).toBeNull();
    expect(h4EadTimes(null, "2026-11-04")).toBeNull();
  });
});

/** A form's own page lists what USCIS posts for each of its categories, whatever the form. */
describe("postedByCategory", () => {
  const posted = parseUscisPosted(
    JSON.stringify({
      published: "2026-10-19",
      postings: ["2026-10-19"],
      project: "https://github.com/jzebedee/uscis",
      newest: [
        { form: "I-140", subtype: "136A-E21", office: "SCD", posted: 3, postedText: "3 Months", requestDate: "2026-04-28", label: "Advanced degree or exceptional ability (E21)" },
        { form: "I-140", subtype: "136A-NIW", office: "SCD", posted: 30, postedText: "30 Months", requestDate: "2024-02-17", label: null },
        { form: "I-140", subtype: "136A-E13", office: "SCD", posted: null, postedText: "See the notes below", requestDate: null, label: "Multinational executive or manager (E13)" },
        { form: "I-485", subtype: "131A", office: "ATL", posted: 9.5, postedText: "9.5 Months", requestDate: "2025-09-01", label: "Employment-based adjustment applications" },
        { form: "I-485", subtype: "131A", office: "NYC", posted: 24, postedText: "24 Months", requestDate: "2024-10-01", label: "Employment-based adjustment applications" },
        { form: "I-485", subtype: "131A", office: "SEA", posted: null, postedText: "See the notes below", requestDate: null, label: "Employment-based adjustment applications" },
      ],
      series: [],
    }),
  );

  it("gives one line a category, with the figure and the ask-after date where one office posts it", () => {
    expect(postedByCategory(posted, "I-140")).toEqual([
      { subtype: "136A-E21", label: "Advanced degree or exceptional ability (E21)", offices: 1, min: 3, max: 3, requestDate: "2026-04-28", note: null },
      { subtype: "136A-NIW", label: "136A-NIW", offices: 1, min: 30, max: 30, requestDate: "2024-02-17", note: null },
      { subtype: "136A-E13", label: "Multinational executive or manager (E13)", offices: 1, min: null, max: null, requestDate: null, note: "See the notes below" },
    ]);
  });

  it("gives the shortest and longest office where several post one category, and no single ask-after date", () => {
    expect(postedByCategory(posted, "I-485")).toEqual([
      { subtype: "131A", label: "Employment-based adjustment applications", offices: 3, min: 9.5, max: 24, requestDate: null, note: null },
    ]);
  });

  it("is empty for a form USCIS posts nothing for, and when the postings can't be had", () => {
    expect(postedByCategory(posted, "I-290B")).toEqual([]);
    expect(postedByCategory(null, "I-140")).toEqual([]);
  });
});

describe("ownPostedTime", () => {
  const row = (form: string, subtype: string, office: string, posted: number | null) => ({ form, subtype, office, posted, postedText: null, requestDate: null, label: null, officeLabel: null });
  const doc = {
    published: "2026-12-15", postings: ["2026-12-15"], series: [], longestGapDays: 40, project: "",
    newest: [row("I-129F", "134A-K", "SCD", 14), row("N-400", "142A", "ATL", 12), row("N-400", "142A", "NYC", 20.5), row("I-130", "a", "SCD", 20), row("I-130", "b", "SCD", 30), row("I-730", "x", "SCD", null)],
  } as unknown as UscisPosted;
  const read = (form: string, month: string | null, grp = "waiting", today = "2026-12-22") => ownPostedTime(doc, today, { form, grp, month });

  it("counts an I-129F's 14 months from the month USCIS received it", () => {
    expect(read("I-129F", "2026-08")).toEqual({ value: "14 months", published: "2026-12-15", yours: "USCIS received this one in August 2026, so that's around October 2027.", late: false });
    expect(read("I-129F", null)?.yours).toBeNull();
  });

  it("says a passed month is past, and gives a span where offices differ", () => {
    expect(read("I-129F", "2025-06")).toMatchObject({ yours: "USCIS received this one in June 2025, longer ago than that.", late: true });
    expect(read("I-129F", "2025-10")?.yours).toBe("USCIS received this one in October 2025, so that's around December 2026.");
    expect(read("N-400", "2026-08")).toMatchObject({ value: "12 to 20.5 months, depending on the office", yours: "USCIS received this one in August 2026, so that's around August 2027 to May 2028." });
    expect(read("N-400", "2025-11")?.yours).toBe("USCIS received this one in November 2025, so that's by about August 2027.");
  });

  it("gives none for a decided case, a form posted by category, a note with no figure, or an old posting", () => {
    expect(read("I-129F", "2026-08", "approved")).toBeNull();
    expect(read("I-130", "2026-08")).toBeNull();
    expect(read("I-730", "2026-08")).toBeNull();
    expect(read("I-129F", "2026-08", "waiting", "2027-06-01")).toBeNull();
  });
});

describe("h1bTimes", () => {
  const row = (subtype: string, posted: number | null, office = "SCD", form = "I-129") => ({ form, subtype, office, posted, postedText: null, requestDate: null, label: null, officeLabel: null });
  const read = (newest: unknown[], today = "2026-12-22") => h1bTimes({ published: "2026-12-15", postings: ["2026-12-15"], series: [], longestGapDays: 40, project: "", newest } as unknown as UscisPosted, today);

  it("reads the three kinds in one sentence, whatever order USCIS lists them in", () => {
    const got = read([row("137-H1B1", 16), row("137-L1", 21.5), row("137-H1B3", 12), row("137-H1B2", 6)])!;
    expect(got.sentence).toBe("USCIS posts 6 months for an H-1B change of status, 12 for an extension and 16 for a visa issued abroad.");
    expect(got.rows.map((r) => [r.subtype, r.office, r.max])).toEqual([["137-H1B2", "SCD", 6], ["137-H1B3", "SCD", 12], ["137-H1B1", "SCD", 16]]);
  });

  it("names the H-1B first when a kind has no figure, and gives a span where offices differ", () => {
    expect(read([row("137-H1B2", null), row("137-H1B3", 1), row("137-H1B1", 4, "CSC"), row("137-H1B1", 6.5, "NSC")])).toMatchObject({
      sentence: "USCIS posts 1 month for an H-1B extension and 4 to 6.5 for a visa issued abroad.",
      rows: [{ subtype: "137-H1B3", office: "SCD" }, { subtype: "137-H1B1", office: null, min: 4, max: 6.5 }],
    });
  });

  it("gives none once the posting is out of date, or without a row for it", () => {
    expect(read([row("137-H1B2", 6)], "2027-06-01")).toBeNull();
    expect(read([row("137-L1", 21.5), row("137-H1B2", 6, "SCD", "I-539")])).toBeNull();
    expect(h1bTimes(null, "2026-12-22")).toBeNull();
  });
});
