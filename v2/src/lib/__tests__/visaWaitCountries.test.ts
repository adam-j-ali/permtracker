import { describe, expect, it } from "vitest";

import { countryAnswer, countrySlug, hasFigure, postMonths, shortestWait, waitCountries } from "../visaWaitCountries";
import { countryWaitPageOfPost } from "@/lib/consular/countryWaitPage";
import { POST_COUNTRY } from "@/lib/consular/postCountries";
import { WORK_POST_COUNTRY } from "@/lib/consular/waitPosts";
import type { WaitCell } from "../visaWaits";

const cell = (post: string, visaClass: string, days: number | null): WaitCell => ({
  post,
  visaClass,
  measure: "next",
  waitText: days === null ? "NA" : `${days} days`,
  kind: days === null ? "na" : "value",
  amount: days,
  unit: days === null ? null : "day",
  bound: null,
  days,
});

describe("the shortest wait in a country", () => {
  it("never counts State's NA as a wait of zero", () => {
    expect(shortestWait([cell("Mumbai (Bombay)", "B1/B2", null), cell("Hyderabad", "B1/B2", 40)])?.posts).toEqual(["Hyderabad"]);
    expect(shortestWait([cell("Hyderabad", "B1/B2", null)])).toBeNull();
    expect(hasFigure([cell("Hyderabad", "B1/B2", null)], ["Hyderabad"])).toBe(false);
  });

  it("says each visa's shortest wait and where, and says no figure where State printed none", () => {
    const newest = [cell("Hyderabad", "B1/B2", 40), cell("Kolkata", "B1/B2", 90), cell("Kolkata", "H,L,O,P,Q", null)];
    expect(countryAnswer("India", ["Hyderabad", "Kolkata"], newest, "2026-12-18")).toBe(
      "Shortest waits in India, December 18, 2026: visitor 40 days at Hyderabad, student and work no figure.",
    );
  });

  it("leaves a month with no reading or no figure as a gap, never zero", () => {
    const now = [cell("Hyderabad", "B1/B2", 40)];
    const [post] = postMonths(now, [{ ...cell("Hyderabad", "B1/B2", null), reading: "2026-10-21" }], ["2026-10-21", "2026-12-18"]);
    expect(post!.months.map((m) => m.days)).toEqual([null, null, null]);
  });
});

describe("the countries with a page", () => {
  it("gives a plain address to every country a consulate is in, and none to a post State added since", () => {
    const countries = [...Object.values(POST_COUNTRY), ...Object.values(WORK_POST_COUNTRY)].map((n) => n.split(",")[0]!.trim());
    expect(countries.map(countrySlug).filter((s) => !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(s))).toEqual([]);
    expect(countrySlug("Côte d'Ivoire")).toBe("cote-d-ivoire");
    expect(waitCountries([cell("Atlantis", "B1/B2", 1)])).toEqual([]);
  });

  it("gives an email the page of a consulate's country, and nothing for a consulate it doesn't know", () => {
    expect(countryWaitPageOfPost("hyderabad")).toBe("/visa-wait-times/india");
    expect(countryWaitPageOfPost("manila")).toBe("/visa-wait-times/philippines");
    expect(countryWaitPageOfPost("atlantis")).toBeNull();
  });
});
