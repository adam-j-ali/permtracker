import { describe, expect, it } from "vitest";

import type { ConsularPause } from "@/lib/consular/facts";
import type { PlaceSummary } from "@/lib/reportedSummary";
import {
  filingMonthAnswer,
  formAsked,
  formLately,
  formTimeAnswer,
  consulateAnswer,
  consulateChoice,
  consulatePlaces,
  lookUpConsulate,
  nvcAnswer,
  officeAnswer,
  officeChoice,
  officePlaces,
  pickPlace,
  type ConsulateRow,
  type Place,
  type OfficeReadings,
} from "@/lib/telegramLookup";
import type { SampleMonthsDoc } from "/lib/sampleMonths";
import type { UscisPosted } from "@/lib/uscisPosted";
import type { OfficeQuarter, OfficeRow } from "@/lib/uscisQuarterlyShape";
import { officeByCode, USCIS_OFFICES, type UscisOffice } from "@/lib/uscisOffices";

const offices = officePlaces();
/** The place the words name, by its name; several or none as a list of names. */
function named<T extends { name: string }>(q: string, places: Place<T>[] = offices as unknown as Place<T>[]): string | string[] | null {
  const p = pickPlace(q, places);
  if ("one" in p) return p.one.name;
  return "some" in p ? p.some.map((x) => x.name) : null;
}

const cell = (printed: string, month: string | null) => ({ printed, month });
const post = (slug: string, name: string, over: Partial<ConsulateRow> = {}): ConsulateRow => ({
  key: name.toLowerCase(),
  slug,
  name,
  now: { employment: cell("Mar-2025", "2025-03"), family: cell("N/A", null), immediate: cell("Nov-2026", "2026-11") },
  issued: 12000,
  employment: 3400,
  ...over,
});
const POSTS = [
  post("mumbai", "Mumbai"),
  post("new-delhi", "New Delhi"),
  post("ciudad-juarez", "Ciudad Juarez"),
  post("guangzhou", "Guangzhou"),
  post("london", "London"),
  post("kabul", "Kabul"),
  post("san-jose", "San Jose"),
  post("san-salvador", "San Salvador"),
];
const consulates = consulatePlaces(POSTS);

describe("which office the words name", () => {
  it("reads an office's code, its city, its state, its initials and the kind words around them", () => {
    expect(named("HAR")).toBe("Hartford");
    expect(named("nbc")).toBe("National Benefits Center");
    expect(named("Hartford")).toBe("Hartford");
    expect(named("the USCIS Hartford field office")).toBe("Hartford");
    expect(named("Connecticut")).toBe("Hartford");
    expect(named("TSC")).toBe("Texas Service Center");
    expect(named("SF")).toBe("San Francisco");
    expect(named("Saint Paul")).toBe("St. Paul");
    expect(named("Ft Myers")).toBe("Fort Myers");
  });

  it("forgives a typo when one office is clearly closest", () => {
    expect(named("Hartfrod")).toBe("Hartford");
    expect(named("Sant Ana")).toBe("Santa Ana");
    expect(named("Brooklin")).toBe("Brooklyn");
    expect(named("Chicgo")).toBe("Chicago");
  });

  it("offers every office a name could be, and the city's own office over its state's", () => {
    expect(named("Portland")).toEqual(["Portland", "Portland"]);
    expect(named("Charleston")).toEqual(["Charleston", "Charleston"]);
    expect(named("Los Angles")).toEqual(["Los Angeles", "Los Angeles County"]);
    // A state, beside the center named for it.
    expect(named("Nebraska")).toEqual(["Omaha", "Nebraska Service Center"]);
    expect(named("New York")).toBe("New York");
  });

  it("shows six of a long list and counts the rest", () => {
    const p = pickPlace("California", offices);
    expect(p).toMatchObject({ exact: true, more: 7 });
    expect("some" in p && p.some).toHaveLength(6);
  });

  it("finds nothing for words that name no office", () => {
    expect(named("pizza")).toBeNull();
    expect(named("xx")).toBeNull();
  });

  it("reads every name it offers back as exactly that office", () => {
    for (const o of USCIS_OFFICES) {
      const p = pickPlace(officeChoice(o), offices);
      expect("one" in p && p.one, officeChoice(o)).toBe(o);
    }
  });
});

describe("which consulate the words name", () => {
  it("reads its city, its country and a typo", () => {
    expect(named("Mumbay", consulates)).toBe("Mumbai");
    expect(named("Juarez", consulates)).toBe("Ciudad Juarez");
    expect(named("Mexico", consulates)).toBe("Ciudad Juarez");
    expect(named("Guangzou", consulates)).toBe("Guangzhou");
    expect(named("New Dehli", consulates)).toBe("New Delhi");
    expect(named("US embassy in England", consulates)).toBe("London");
    expect(named("India", consulates)).toEqual(["Mumbai", "New Delhi"]);
    expect(named("xyz", consulates)).toBeNull();
  });

  it("reads every name it offers back as exactly that consulate", () => {
    for (const p of POSTS) {
      const got = pickPlace(consulateChoice(p), consulates);
      expect("one" in got && got.one, consulateChoice(p)).toBe(p);
    }
  });

  it("answers the names it could be when the words name no one consulate", async () => {
    expect(await lookUpConsulate("India", { asOf: "2026-12-01", issuedFrom: null, issuedTo: null, posts: POSTS })).toEqual({
      found: false,
      why: "several",
      asked: "India",
      choices: ["Mumbai, India", "New Delhi, India"],
      more: 0,
      index: { label: "Consulates", path: "/consular-posts" },
    });
    expect(await lookUpConsulate("San", { asOf: null, issuedFrom: null, issuedTo: null, posts: POSTS })).toMatchObject({
      found: false,
      why: "near",
      choices: ["San Jose, Costa Rica", "San Salvador, El Salvador"],
    });
    expect(await lookUpConsulate("xyz", { asOf: null, issuedFrom: null, issuedTo: null, posts: POSTS })).toMatchObject({ found: false, why: "none", choices: [] });
  });
});

const office = (code: string): UscisOffice => officeByCode(code)!;
const posted = (rows: { office: string; subtype: string; posted: number }[]): UscisPosted =>
  ({
    published: "2026-12-09",
    postings: ["2026-12-09"],
    newest: rows.map((r) => ({ form: "I-485", subtype: r.subtype, office: r.office, posted: r.posted, postedText: null, requestDate: null, label: null, officeLabel: null })),
    series: [],
    longestGapDays: null,
    project: "",
  }) as UscisPosted;
const summary = (median: number | null): PlaceSummary =>
  ({ today: "2026-12-21", cases: 40, steps: [{ id: "i485-gc", label: "", group: "i485", verified: false, n: 40, windowDays: 365, median, p25: null, p75: null, before: null, allTime: 40, months: [] }] }) as PlaceSummary;
const row = (code: string, pending: number | null, approved: number | null): OfficeRow =>
  ({ state: "", office: "", code, suppressed: 0, empPending: pending, empApproved: approved }) as OfficeRow;
const quarters = (byCode: Record<string, OfficeRow>): OfficeQuarter[] => [{ fy: 2026, quarter: 3, quarterEnd: "2026-06-30", sourceFile: "", byCode }];
const readings = (over: Partial<OfficeReadings>): OfficeReadings => ({ posted: null, ownPosted: [], summary: null, quarters: [], n400: null, ...over });

describe("an office's answer", () => {
  it("adds the office's I-130 pace, and nothing for a withheld count or a service center", () => {
    const quarter = (denied: number | null) => ({ newest: { fy: 2026, quarter: 4 }, rows: [{ fy: 2026, quarter: 4, quarterEnd: "2026-09-30", sourceFile: "", received: 1, approved: 1512, denied, pending: 100063 }] });
    const line = "I-130s here: 2,036 decided in Jul to Sep 2026, and 100,063 waiting at the end.";
    expect(officeAnswer(office("HOU"), readings({ i130: quarter(524) })).lines).toContain(line);
    expect(officeAnswer(office("HOU"), readings({ i130: quarter(null) })).lines.join(" ")).not.toContain("I-130s here");
    expect(officeAnswer(office("NSC"), readings({ i130: quarter(524) })).lines.join(" ")).not.toContain("I-130s here");
  });

  it("adds the wait for the interview people here report", () => {
    const s = summary(412);
    s.steps.push({ ...s.steps[0]!, id: "i485-interview", median: 219 });
    expect(officeAnswer(office("HAR"), readings({ summary: s })).lines).toContain(
      "Those who had an interview had it a median of 219 days after filing, in the last 12 months.",
    );
    // With too few green cards for a figure, the interview's own line still says whose cases it counts.
    s.steps = s.steps.filter((x) => x.id === "i485-interview");
    expect(officeAnswer(office("HAR"), readings({ summary: s })).lines).toContain(
      "People whose I-485 was here and who had an interview had it a median of 219 days after filing, in the last 12 months.",
    );
  });

  it("leads with USCIS's posted time and its date, this office's own beside it, then what people here report", () => {
    const a = officeAnswer(
      office("HAR"),
      readings({
        posted: posted([{ office: "FOD", subtype: "131A", posted: 8 }]),
        ownPosted: [["2026-11-04", 12], ["2026-12-09", 11.5]],
        summary: summary(412),
        quarters: quarters({ HAR: row("HAR", 3200, 640) }),
      }),
    );
    expect(a).toEqual({
      found: true,
      title: "Hartford, Connecticut",
      lines: [
        "USCIS posts 8 months for employment-based I-485s at every field office and 11.5 months for family-based ones here, as of December 9, 2026.",
        "People whose I-485 was here report a median of 412 days from filing to the green card, in the last 12 months.",
      ],
      link: { label: "I-485s at the Hartford field office", path: "/i485-by-field-office/hartford-connecticut" },
    });
  });

  it("leaves out an office's own time from an older posting", () => {
    const a = officeAnswer(office("HAR"), readings({ posted: posted([{ office: "FOD", subtype: "131A", posted: 8 }]), ownPosted: [["2026-11-04", 12]] }));
    expect(a.lines).toEqual(["USCIS posts 8 months for employment-based I-485s at every field office, as of December 9, 2026."]);
  });

  it("gives a center USCIS's count of its pile, since no time is posted for it", () => {
    const a = officeAnswer(office("NSC"), readings({ posted: posted([{ office: "FOD", subtype: "131A", posted: 8 }]), quarters: quarters({ NSC: row("NSC", 41000, 9100) }) }));
    expect(a.title).toBe("Nebraska Service Center");
    expect(a.lines).toEqual([
      "The Nebraska Service Center held 41,000 employment-based I-485s on June 30, 2026, by USCIS's own count. It approved 9,100 in the three months before.",
    ]);
  });

  it("says so when no file holds a figure for the office", () => {
    expect(officeAnswer(office("NSC"), readings({})).lines).toEqual(["USCIS's newest files have no I-485 figure for the Nebraska Service Center yet."]);
  });
});

describe("NVC's answer", () => {
  it("prints both of State's days, how far behind each is, and the week's date", () => {
    const a = nvcAnswer({ asOf: "2026-12-14", createdThrough: "2026-12-05", reviewedThrough: "2026-10-06", creationLagDays: 9, reviewLagDays: 69 });
    expect(a.lines).toEqual([
      "Creating cases USCIS sent on December 5, 2026, 9 days behind.",
      "Reviewing documents sent on October 6, 2026, 69 days behind.",
      "From the State Department's NVC Timeframes page, as of December 14, 2026.",
    ]);
    expect(a.link.path).toBe("/nvc-waiting-list#nvc-now-h");
    expect(nvcAnswer(null).lines).toHaveLength(1);
  });
});

const PAUSED: ConsularPause = { status: "paused", since: "2026-08-25", sinceLabel: "about August 25, 2026" } as ConsularPause;
const RESUMED: ConsularPause = { ...PAUSED, status: "resumed" };
const INDEX = { asOf: "2026-12-01", issuedFrom: "2025-10", issuedTo: "2026-09" };

describe("a consulate's answer", () => {
  it("leads with the employment month and its date, then the other two, then the pause", () => {
    const a = consulateAnswer(POSTS[0]!, INDEX, PAUSED);
    expect(a).toEqual({
      found: true,
      title: "Mumbai, India",
      lines: [
        "Employment cases: NVC is scheduling those documentarily complete in Mar-2025, 21 months back, State's update of December 1, 2026.",
        "Family preference: no month shown. Immediate relative: Nov-2026, 1 month back.",
        "Consulate interviews are paused at most posts: State postponed immigrant visa interviews worldwide from about August 25, 2026 and has named no end date.",
      ],
      link: { label: "Mumbai: immigrant visas", path: "/consular-posts/mumbai" },
    });
    expect(consulateAnswer(POSTS[0]!, INDEX, RESUMED).lines).toHaveLength(2);
  });

  it("names a post State says isn't holding interviews, and where it sends them", () => {
    const a = consulateAnswer(POSTS[5]!, INDEX, PAUSED);
    expect(a.lines).toContain("The US embassy or consulate in Kabul isn't holding immigrant visa interviews now. State sends immigrant visa cases from there to Islamabad.");
  });

  it("gives the visas issued when State's scheduling table doesn't list the post", () => {
    const a = consulateAnswer(post("london", "London", { now: null }), INDEX, RESUMED);
    expect(a.lines).toEqual([
      "State's scheduling table doesn't list London, so there's no month to show for it yet.",
      "The consulate in London issued 12,000 immigrant visas from October 2025 to September 2026, 3,400 of them employment-based.",
    ]);
  });
});

describe("a consulate in a country the entry proclamation lists", () => {
  it("adds the line by nationality, and none for one it doesn't list", () => {
    const line = (slug: string, name: string) => consulateAnswer(post(slug, name, { now: null }), INDEX, RESUMED).lines.filter((l) => l.includes("Proclamation 10998"));
    expect(line("addis-ababa", "Addis Ababa")).toHaveLength(0);
    expect(line("rangoon", "Rangoon")).toEqual([
      "Proclamation 10998 also restricts immigrant visas for Burmese nationals, whichever consulate they apply at, with exceptions. In effect since January 1, 2026.",
    ]);
  });
});

describe("the words", () => {
  it("carry no em dash and no exclamation mark", () => {
    const all = [
      officeAnswer(office("HAR"), readings({ posted: posted([{ office: "FOD", subtype: "131A", posted: 8 }]), summary: summary(400) })),
      nvcAnswer({ asOf: "2026-12-14", createdThrough: "2026-12-05", reviewedThrough: "2026-10-06", creationLagDays: 9, reviewLagDays: 69 }),
      consulateAnswer(POSTS[5]!, INDEX, PAUSED),
    ];
    for (const a of all) for (const line of [a.title, ...a.lines, a.link.label]) expect(line).not.toMatch(/[—!]/);
  });
});

describe("a form's posted time", () => {
  const doc: UscisPosted = {
    published: "2026-11-30",
    postings: ["2026-11-30"],
    series: [],
    longestGapDays: 40,
    project: "x",
    newest: [
      { form: "I-130", subtype: "134-IR", office: "SCD", posted: 14.5, postedText: "14.5 Months", requestDate: null, label: "Spouse of a citizen", officeLabel: null },
    ],
  };
  const page = formAsked("i 130")!;

  it("is asked for by the form's name, never by an office's", () => {
    expect(page.form).toBe("I-130");
    expect(formAsked("N400")?.form).toBe("N-400");
    expect(formAsked("Hartford")).toBeNull();
    expect(formAsked("NSC")).toBeNull();
  });

  it("says each category's months with the posting's day", () => {
    const a = formTimeAnswer(page, doc, "2026-12-22");
    expect(a.lines[0]).toContain("posted November 30, 2026");
    expect(a.lines[1]).toBe("Spouse of a citizen: 14.5 months");
    expect(a.link.path).toBe("/uscis-processing-times/i-130");
  });

  it("adds what changed lately under a current time, and nothing under an old one", () => {
    const days = (n: number) => Array.from({ length: 7 }, () => [n, 0] as [number, number]);
    const lately = formLately("I-130", {
      pair: { on: "2026-11-30", was: "2026-10-30", rows: [{ subtype: "134-IR", office: "SCD", label: "Spouse of a citizen", now: 14.5, before: 13 }] },
      sample: null,
      weeks: { from: "2026-12-15", to: "2026-12-21", holidays: [], forms: { "I-130": { now: days(120), before: days(100) } } },
    });
    expect(lately).toEqual([
      "In its November 30, 2026 posting, USCIS raised its I-130 time from 13 to 14.5 months, against the October 30, 2026 posting.",
      "In the 7 days to December 21, 2026, our sample saw 840 I-130s approved, 20% more than the 7 days before (700).",
    ]);
    expect(formTimeAnswer(page, doc, "2026-12-22", lately).lines.slice(-2)).toEqual(lately);
    expect(formTimeAnswer(page, doc, "2027-06-01", lately).lines).toHaveLength(1);
    expect(formLately("I-130", { pair: null, sample: null, weeks: null })).toEqual([]);
  });

  it("quotes no months from a posting too old to stand for now", () => {
    const a = formTimeAnswer(page, doc, "2027-06-01");
    expect(a.lines.join(" ")).not.toContain("14.5");
  });
});

describe("the 75-country pause, on a consulate's answer", () => {
  const place = (slug: string, name: string) => ({ key: slug, slug, name, now: null, issued: null, employment: null });
  const index = { asOf: null, issuedFrom: null, issuedTo: null };
  const row = (month: string, all75: number) => ({ month, all75, eb75: 0, ebOther: 0, allOther: 0 });
  const seventyFive = [row("2025-10", 1000), row("2026-10", 400)];

  it("names the refusals, the day a court ended them and the newest month, for a country among the 75 alone", () => {
    expect(consulateAnswer(place("accra", "Accra"), index, undefined, { seventyFive }).lines.join(" ")).toContain(
      "State refused immigrant visas to nationals of 75 countries, this one among them, from January 21, 2026 until a court ended it on August 21, 2026. Nationals of the 75 got 400 in October 2026, down 60% on October 2025.",
    );
    expect(consulateAnswer(place("athens", "Athens"), index, undefined, { seventyFive }).lines.join(" ")).not.toContain("75 countries");
    expect(consulateAnswer(place("accra", "Accra"), index, undefined, {}).lines.join(" ")).not.toContain("75 countries");
  });
});

describe("a consulate's K-1 visas", () => {
  const post = { key: "manila", slug: "manila", name: "Manila", now: null, issued: null, employment: null };
  const index = { asOf: null, issuedFrom: null, issuedTo: null };

  it("says the newest month State's table is held for, with its month", () => {
    const niv = { months: ["2026-10", "2026-11"], held: ["2026-10", "2026-11"], byMonth: new Map([["2026-11", { K1: 412 }]]) };
    const a = consulateAnswer(post, index, undefined, { niv });
    expect(a.lines.some((l) => l.startsWith("K-1 fiancé(e) visas issued here in November 2026: 412"))).toBe(true);
  });

  it("labels the refusal count worldwide with its fiscal year", () => {
    const refusals = { fy: 2025, immigrantFindings: 120000, top: { code: "221(g)", found: 60000 } };
    const line = consulateAnswer(post, index, undefined, { refusals }).lines.at(-1)!;
    expect(line).toContain("Worldwide, not at this consulate: in FY2025");
    expect(line).toContain("221(g) (60,000)");
  });

  it("says nothing for a post State's tables don't list", () => {
    const niv = { months: ["2026-11"], held: ["2026-11"], byMonth: new Map() };
    expect(consulateAnswer(post, index, undefined, { niv }).lines.join(" ")).not.toContain("K-1");
  });
});

describe("a form's filing month", () => {
  const g = (count: number) => ({ count, estimated: count, share: count / 100, low: count / 100 - 0.05, high: count / 100 + 0.05 });
  const none = { count: 0, estimated: 0, share: 0, low: 0, high: 0 };
  const figure = (approved: number, waiting: number) => ({ counted: 100, walked_cases: 0, drawn_cases: 100, rest_unknown: false, rest_share: null, groups: { approved: g(approved), denied: none, withdrawn: none, closed: none, revoked: none, rfe: none, waiting: g(waiting) } });
  const sample = { as_of: "2026-12-21", groups: [], by_month: { "2025-10": { "I-485": figure(70, 30) }, "2025-11": { "I-485": figure(40, 60) }, "2026-12": { "I-485": figure(1, 99) } } } as unknown as SampleMonthsDoc;

  it("says where that month's cases stand, from the page's own row, and how to hear when it's reached", () => {
    const a = filingMonthAnswer("I-485", "2025-11", sample);
    expect(a.title).toBe("I-485 cases filed online in November 2025");
    expect(a.lines[0]).toBe("Approved: 40%, likely 35% to 45%");
    expect(a.lines).toContain("From 100 cases checked on USCIS's Case Status page, a random daily draw, as of December 21, 2026.");
    expect(a.lines.at(-1)).toBe("Send /month I-485 2025-11 to hear when at least half are decided.");
    expect(a.link.path).toBe("/uscis-processing-times/i-485/2025-11");
  });

  it("offers no follow for a month already reached, and never reads a missing or filling month as zero", () => {
    expect(filingMonthAnswer("I-485", "2025-10", sample).lines.join(" ")).not.toContain("/month");
    expect(filingMonthAnswer("I-485", "2026-12", sample).lines).toEqual(["December 2026 hadn't ended on December 21, 2026, the day of our newest figures, so there's nothing to count yet."]);
    expect(filingMonthAnswer("I-485", "2019-01", sample).lines).toEqual(["We don't have figures for I-485s filed in January 2019."]);
  });
});
