/**
 * A DACA, TPS or asylum case's own days on the calendar page (convex/lib/roadDays.ts): the same days its case page and
 * its reminders read, shown to the account alone while the switch is on, and never on a calendar outside the site.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { caseToCalendarEvents } from "../../src/lib/calendar/event-mapper";
import { toCalendarCaseData } from "../../src/lib/calendar/fromQuery";
import { createAuthenticatedContext, createTestContext, setupSchedulerTests } from "../../test-utils/convex";
import { api } from "../_generated/api";
import { extractCalendarEvents } from "../lib/calendarEventExtractor";
import { calendarSyncCase } from "../lib/caseDates";
import { calendarRoadDays } from "../lib/roadDays";
import { DESIGNATIONS } from "../lib/tpsDesignations";

const ending = DESIGNATIONS.find((d) => d.country === "SD")!;
const windowed = DESIGNATIONS.find((d) => d.status === "designated" && d.reregistration)!;

describe("the days a DACA, TPS or asylum case puts on the calendar page", () => {
  it("TPS: the window's two days while each is ahead and the person hasn't re-registered, and the day TPS ends", () => {
    const { opens, closes } = windowed.reregistration!;
    const c = { caseBasis: "tps", tpsCountry: windowed.country };
    expect(calendarRoadDays(c, opens)).toEqual([
      { type: "tps_reregistration_closes", date: closes },
      { type: "tps_reregistration_opens", date: opens },
    ]);
    expect(calendarRoadDays({ ...c, tpsReregistrationDate: opens }, opens)).toEqual([]);
    const sudan = { caseBasis: "tps", tpsCountry: "SD" };
    expect(calendarRoadDays(sudan, "2026-12-22")).toEqual([{ type: "tps_ends", date: ending.endsOn }]);
    expect(calendarRoadDays(sudan, "2099-01-01")).toEqual([]);
    expect(calendarRoadDays({ caseBasis: "employment", tpsCountry: "SD" }, "2026-12-22")).toEqual([]);
  });

  describe("on the page", () => {
    setupSchedulerTests();
    beforeEach(() => void vi.setSystemTime(new Date("2026-12-22T17:00:00Z")));
    afterEach(() => void vi.unstubAllEnvs());

    const eventsOf = async () => {
      const t = createTestContext();
      const user = await createAuthenticatedContext(t, "Person");
      vi.stubEnv("TPS_ROAD", "on");
      vi.stubEnv("FIRM_ROADS_OPEN", "on");
      const id = await user.mutation(api.cases.create, { caseBasis: "tps", tpsCountry: "SD" });
      const rows = await user.query(api.calendar.getCalendarEvents, {});
      const doc = await t.run((ctx) => ctx.db.get(id));
      return { shown: rows.flatMap((r) => caseToCalendarEvents(toCalendarCaseData(r))), synced: extractCalendarEvents(calendarSyncCase(doc!), {} as never) };
    };

    it("shows the day by name with the days left, and sends it to no outside calendar", async () => {
      vi.stubEnv("ROAD_DAYS_REMINDERS_OPEN", "on");
      const { shown, synced } = await eventsOf();
      expect(shown.map((e) => [e.title, e.deadlineType, e.daysUntil])).toEqual([["TPS ends", "tpsEnds", 56]]);
      expect(synced.events).toEqual([]);
    });

    it("shows nothing while the switch is off", async () => {
      expect((await eventsOf()).shown).toEqual([]);
    });
  });
});
