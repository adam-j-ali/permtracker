import { describe, expect, it } from "vitest";

import type { BulletinMonth, PaceBasis } from "@/lib/perm";
import {
  PLACE_IN_LINE_PATH,
  countryKeyOf,
  casePlaceHref,
  cutoffZones,
  filingVerdict,
  gapWords,
  i485LineOf,
  parsePlaceQuery,
  placeCategories,
  placeInLineHref,
  placeLineName,
  reachOf,
  writePlaceQuery,
} from "@/lib/placeInLine";

/**
 * One page answers "where am I in the green card line?" (Dec 13 2026): the priority date against both bulletin charts,
 * the people ahead, the I-485s pending ahead and when the date should come current. Three older pages asked the same
 * question in three URL shapes, and their links still arrive (a 308 keeps the query), so the page reads all of them.
 */

const CATEGORIES = ["EB1", "EB2", "EB3", "EW3", "EB4", "EB5", "EB5R", "EB5HU", "EB5I", "CRW"];
const q = (s: string) => new URLSearchParams(s);

describe("parsePlaceQuery", () => {
  it("reads the green card line's links: category, country and pd", () => {
    // Act
    const sel = parsePlaceQuery(q("category=EW3&country=worldwide&pd=2023-05-01"), CATEGORIES);
    // Assert
    expect(sel).toEqual({ category: "EW3", country: "worldwide", priorityDate: "2023-05-01" });
  });

  it("reads the I-485 page's links: USCIS's country spelling and a priority date's year and month", () => {
    // Act
    const sel = parsePlaceQuery(q("country=India&category=EB2&year=2013&month=1"), CATEGORIES);
    const rest = parsePlaceQuery(q("country=Rest+of+the+World&category=EB5U&year=2019&month=11"), CATEGORIES);
    // Assert
    expect(sel).toEqual({ category: "EB2", country: "india", priorityDate: "2013-01-01" });
    expect(rest).toEqual({ category: "EB5", country: "worldwide", priorityDate: "2019-11-01" });
  });

  it("takes a code in any case, and a full date over a year and month", () => {
    // Act
    const sel = parsePlaceQuery(q("category=eb3&country=CHINA&pd=2020-02-29&year=2013&month=1"), CATEGORIES);
    // Assert
    expect(sel).toEqual({ category: "EB3", country: "china", priorityDate: "2020-02-29" });
  });

  it("leaves out anything it can't read, so the page keeps its own choice for that part", () => {
    // Act
    const sel = parsePlaceQuery(q("category=XX&country=mars&pd=2027-13-40&year=13&month=0"), CATEGORIES);
    const badDay = parsePlaceQuery(q("pd=2023-02-30"), CATEGORIES);
    const badMonth = parsePlaceQuery(q("year=2013&month=13"), CATEGORIES);
    // Assert
    expect(sel).toEqual({});
    expect(badDay).toEqual({});
    expect(badMonth).toEqual({});
  });

  it("reads a year alone as its January, as the I-485 inventory counts it", () => {
    expect(parsePlaceQuery(q("year=2016"), CATEGORIES)).toEqual({ priorityDate: "2016-01-01" });
  });

  it("offers only the categories the page holds", () => {
    expect(parsePlaceQuery(q("category=CRW"), ["EB2"])).toEqual({});
    expect(parsePlaceQuery(q("category=CRW"), CATEGORIES)).toEqual({ category: "CRW" });
  });
});

describe("placeInLineHref", () => {
  it("links the page with the line and the date, the shape it writes itself", () => {
    expect(placeInLineHref({ category: "EB2", country: "india", priorityDate: "2014-06-15" })).toBe(
      `${PLACE_IN_LINE_PATH}?category=EB2&country=india&pd=2014-06-15`,
    );
  });

  it("leaves out what isn't known, and adds a section", () => {
    expect(placeInLineHref({})).toBe(PLACE_IN_LINE_PATH);
    expect(placeInLineHref({ category: "EB3", country: "china", priorityDate: "" }, "people-ahead")).toBe(
      `${PLACE_IN_LINE_PATH}?category=EB3&country=china#people-ahead`,
    );
  });
});

describe("casePlaceHref", () => {
  it("opens the page on a saved case's own line and priority date", () => {
    // Act
    const href = casePlaceHref({ ebCategory: "EB-2", countryOfBirth: "IN", eta9089FilingDate: "2019-06-03" });
    // Assert
    expect(href).toBe(`${PLACE_IN_LINE_PATH}?category=EB2&country=india&pd=2019-06-03`);
  });

  it("opens it plain for a family case, and on what's known when the case lacks a part", () => {
    expect(casePlaceHref({ caseBasis: "family", familyCategory: "F2A", countryOfBirth: "MX", i130FilingDate: "2021-01-04" })).toBe(PLACE_IN_LINE_PATH);
    expect(casePlaceHref({ ebCategory: "EB-3-skilled", countryOfBirth: "CA" })).toBe(`${PLACE_IN_LINE_PATH}?category=EB3&country=worldwide`);
    expect(casePlaceHref({})).toBe(PLACE_IN_LINE_PATH);
  });
});

describe("writePlaceQuery", () => {
  it("writes the selection, drops the I-485 page's year and month, and keeps every other parameter", () => {
    // Arrange
    const current = q("country=India&category=EB2&year=2013&month=1&releases=2");
    // Act
    const next = writePlaceQuery(current, { category: "EB3", country: "philippines", priorityDate: "2021-03-04" });
    // Assert
    expect(next.toString()).toBe("releases=2&category=EB3&country=philippines&pd=2021-03-04");
    expect(current.toString()).toBe("country=India&category=EB2&year=2013&month=1&releases=2");
  });

  it("drops pd when the date is cleared", () => {
    expect(writePlaceQuery(q("pd=2021-03-04"), { category: "EB2", country: "india", priorityDate: "" }).toString()).toBe(
      "category=EB2&country=india",
    );
  });
});

describe("the I-485 inventory's spelling of a line", () => {
  it("maps the bulletin's keys to USCIS's and back", () => {
    expect(i485LineOf("EB5", "worldwide")).toEqual({ country: "Rest of the World", category: "EB5U" });
    expect(i485LineOf("EB2", "india")).toEqual({ country: "India", category: "EB2" });
    expect(countryKeyOf("Rest of the World")).toBe("worldwide");
    expect(countryKeyOf("Philippines")).toBe("philippines");
    expect(countryKeyOf("Atlantis")).toBeNull();
  });

  it("names a line the bulletin prints, and the religious workers line the inventory alone carries", () => {
    expect(placeLineName("EB2", "india")).toBe("EB-2 India");
    expect(placeLineName("EW3", "worldwide")).toBe("EB-3 Other Workers, Rest of World");
    expect(placeLineName("CRW", "mexico")).toBe("EB-4 Religious Workers, Mexico");
  });
});

describe("placeCategories", () => {
  it("offers the bulletin's lines in its order, and the inventory's own religious workers line after EB-4", () => {
    // Act
    const cats = placeCategories(["EB1", "EB2", "EB3", "EW3", "EB4", "EB5", "EB5R"], ["EB2", "CRW", "EB5U", "EB5R", "EB1", "CRW"]);
    // Assert
    expect(cats).toEqual(["EB1", "EB2", "EB3", "EW3", "EB4", "CRW", "EB5", "EB5R"]);
  });

  it("adds an inventory-only line at the end when the bulletin has no EB-4 row", () => {
    expect(placeCategories(["EB2", "EB3"], ["CRW"])).toEqual(["EB2", "EB3", "CRW"]);
  });
});

describe("gapWords", () => {
  it.each([
    [1, "1 day"],
    [20, "20 days"],
    [31, "1 month"],
    [500, "16 months"],
    [700, "23 months"],
    [730, "2.0 years"],
    [3000, "8.2 years"],
    [4000, "11 years"],
  ])("%d days reads %s", (days, words) => {
    expect(gapWords(days)).toBe(words);
  });
});

describe("filingVerdict", () => {
  const bulletins: BulletinMonth[] = [
    { bulletinMonth: "2026-12", finalAction: { EB2: { india: "01JAN13" } }, datesForFiling: { EB2: { india: "15JAN15", china: "C" }, EB3: { india: "U" } } },
    { bulletinMonth: "2027-01", finalAction: { EB2: { india: "01FEB13" } }, datesForFiling: { EB2: { india: "01FEB15" } } },
  ];

  it("reads the chart USCIS names for its month, never the newest bulletin by default", () => {
    // Act
    const can = filingVerdict(bulletins, "2026-12", "Dates for Filing", "EB2", "india", "2014-06-15");
    const late = filingVerdict(bulletins, "2026-12", "Dates for Filing", "EB2", "india", "2015-03-16");
    // Assert
    expect(can).toEqual({ month: "2026-12", chart: "Dates for Filing", cutoff: { kind: "date", iso: "2015-01-15" }, can: true, daysLate: null });
    expect(late?.can).toBe(false);
    expect(late?.daysLate).toBe(60);
  });

  it("counts only dates earlier than the cutoff, as State prints on every chart", () => {
    expect(filingVerdict(bulletins, "2026-12", "Dates for Filing", "EB2", "india", "2015-01-15")).toMatchObject({ can: false, daysLate: 0 });
  });

  it("reads C as open to every date and U as closed", () => {
    expect(filingVerdict(bulletins, "2026-12", "Dates for Filing", "EB2", "china", "2024-01-01")?.can).toBe(true);
    expect(filingVerdict(bulletins, "2026-12", "Dates for Filing", "EB3", "india", "2001-01-01")).toMatchObject({ can: false, cutoff: { kind: "unavailable" } });
  });

  it("says nothing when the archive doesn't hold USCIS's month or the line", () => {
    expect(filingVerdict(bulletins, "2027-02", "Final Action Dates", "EB2", "india", "2010-01-01")).toBeNull();
    expect(filingVerdict(bulletins, "2027-01", "Final Action Dates", "EB4", "india", "2010-01-01")).toBeNull();
    expect(filingVerdict(bulletins, null, null, "EB2", "india", "2010-01-01")).toBeNull();
  });
});

describe("reachOf", () => {
  const moving: PaceBasis = { latest: { kind: "date", iso: "2025-04-01" }, movedDays: 180, spanMonths: 12, retrogressions: [] };

  it("is now for a current line or a date earlier than the cutoff, and shut or stalled where no pace can date it", () => {
    expect(reachOf({ ...moving, latest: { kind: "current" } }, "2030-01-01", "2026-11", null)).toEqual({ kind: "now" });
    expect(reachOf(moving, "2024-01-01", "2026-11", null)).toEqual({ kind: "now" });
    expect(reachOf({ ...moving, latest: { kind: "unavailable" } }, "2024-01-01", "2026-11", null)).toEqual({ kind: "shut" });
    expect(reachOf({ ...moving, movedDays: 0 }, "2026-01-01", "2026-11", null)).toEqual({ kind: "stalled" });
    // A day of movement over years would put it in the year 9965.
    expect(reachOf({ ...moving, movedDays: 1, spanMonths: 58 }, "2030-01-01", "2026-11", null)).toEqual({ kind: "stalled" });
    expect(reachOf(null, "2026-01-01", "2026-11", null)).toBeNull();
  });

  it("never names the bulletin the date already isn't current in: the cutoff day itself waits for the next one", () => {
    // Act: a date ON the cutoff is zero months away by the pace, but a date is current only when it's earlier.
    const r = reachOf(moving, "2025-04-01", "2026-11", null);
    // Assert
    expect(r?.kind).toBe("window");
    if (r?.kind !== "window") return;
    expect([r.low, r.mid, r.high].every((d) => d >= "2026-12-01")).toBe(true);
  });

  it("dates the rest by the planner's own rule, widened by the measured miss", () => {
    // Act
    const r = reachOf(moving, "2025-12-15", "2026-11", () => 3);
    // Assert: 258 days past the cutoff at 15 days a month is 17.2 months, three either side.
    expect(r?.kind).toBe("window");
    if (r?.kind !== "window") return;
    expect(r.months).toEqual({ low: 14.2, mid: 17.2, high: 20.2 });
    expect(r.low < r.mid && r.mid < r.high).toBe(true);
    expect(r.mid.slice(0, 7)).toBe("2028-04");
  });
});

describe("cutoffZones", () => {
  const TODAY = "2026-12-31";
  const on = (iso: string) => ({ kind: "date", iso }) as const;

  it("puts a date in the zone the bulletin puts it in, on either side of each cutoff", () => {
    // Act
    const at = (pd: string) => cutoffZones(on("2014-03-01"), on("2015-01-15"), pd, TODAY)!;
    // Assert: earlier than the cutoff is in its zone; the cutoff day itself is at its end, not inside.
    expect(at("2014-02-28").you!).toBeLessThan(at("2014-02-28").approve);
    expect(at("2014-03-01").you!).toBe(at("2014-03-01").approve);
    expect(at("2015-01-14").you!).toBeGreaterThan(at("2015-01-14").approve);
    expect(at("2015-01-14").you!).toBeLessThan(at("2015-01-14").file);
    expect(at("2020-06-01").you!).toBeGreaterThan(at("2020-06-01").file);
  });

  it("fills the bar for a current chart, and gives a chart with no numbers no zone", () => {
    // Act
    const current = cutoffZones({ kind: "current" }, { kind: "current" }, "2024-01-01", TODAY);
    const shut = cutoffZones({ kind: "unavailable" }, on("2025-01-01"), null, TODAY);
    // Assert
    expect(current).toMatchObject({ approve: 100, file: 100 });
    expect(shut!.approve).toBe(0);
    expect(shut!.file).toBeGreaterThan(0);
  });

  it("adds no filing zone when the filing cutoff isn't later, and draws nothing without a date to draw", () => {
    // Act
    const same = cutoffZones(on("2022-04-01"), on("2021-01-01"), null, TODAY)!;
    // Assert
    expect(same.file).toBe(same.approve);
    expect(cutoffZones({ kind: "current" }, { kind: "current" }, null, TODAY)).toBeNull();
    expect(cutoffZones(null, null, "2024-01-01", TODAY)).toBeNull();
  });
});
