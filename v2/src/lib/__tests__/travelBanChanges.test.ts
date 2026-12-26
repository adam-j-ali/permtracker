import { describe, expect, it } from "vitest";

import { addDaysToISO, isValidISODate } from "@convex/lib/dateValidation";
import { TRAVEL_BAN, TRAVEL_BAN_CHANGES, TRAVEL_BAN_COUNTRIES } from "../travelBan";

/** The 39 countries Proclamation 10998 lists, read December 23 2026: the list the changes start from. */
const STARTED_FROM =
  "AF AG AO BF BI BJ CG CI CU DM ER GA GM GQ HT IR LA LY ML MM MR MW NE NG SD SL SN SO SS SY TD TG TM TO TZ VE YE ZM ZW".split(" ");

describe("the dated changes to the proclamation's list", () => {
  it("account for every country on it, so the list can't move without the change people are told of", () => {
    const listed = new Set(STARTED_FROM);
    for (const c of TRAVEL_BAN_CHANGES) {
      for (const code of c.added) {
        expect(listed.has(code), `${code} was listed already`).toBe(false);
        listed.add(code);
      }
      for (const code of c.removed) expect(listed.delete(code), `${code} wasn't listed`).toBe(true);
    }
    expect([...listed].sort()).toEqual(TRAVEL_BAN_COUNTRIES.map((c) => c.code).sort());
  });

  it("each carry real days in order, and the proclamation's own page", () => {
    let last = "2025-12-19";
    for (const c of TRAVEL_BAN_CHANGES) {
      expect(isValidISODate(c.published) && isValidISODate(c.recorded)).toBe(true);
      expect(c.published > last && c.recorded >= c.published && c.recorded <= addDaysToISO(TRAVEL_BAN.checked, 1)).toBe(true);
      expect(c.url).toMatch(/^https:\/\/www\.(federalregister|whitehouse)\.gov\//);
      last = c.published;
    }
  });
});
