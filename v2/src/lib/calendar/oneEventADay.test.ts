import { describe, expect, it } from "vitest";
import type { Id } from "@convex/_generated/dataModel";

import { oneEventADay } from "./oneEventADay";
import { createCalendarEvent, type DeadlineType } from "./types";

const event = (caseId: string, day: number, deadlineType: DeadlineType, what: string) =>
  createCalendarEvent({
    id: `${caseId}-${deadlineType}-${day}`,
    title: `${what}: Acme Corp`,
    start: new Date(2026, 6, day),
    end: new Date(2026, 6, day),
    allDay: true,
    caseId: caseId as Id<"cases">,
    deadlineType,
    stage: "pwd",
    isFilingWindow: false,
    daysUntil: -5,
    employerName: "Acme Corp",
  });

describe("a case's calendar deadlines on one day", () => {
  it("count once, each still named before the employer, and never join two cases or two days", () => {
    const rows = oneEventADay([
      event("a", 19, "pwdExpires", "PWD expires"),
      event("a", 19, "filingWindowCloses", "ETA window closes"),
      event("b", 19, "pwdExpires", "PWD expires"),
      event("a", 20, "rfiDue", "Request for information"),
    ]);
    expect(rows.map((e) => [e.caseId, e.title])).toEqual([
      ["a", "PWD expires and ETA window closes: Acme Corp"],
      ["b", "PWD expires: Acme Corp"],
      ["a", "Request for information: Acme Corp"],
    ]);
  });

  it("leave a recorded day on its own row", () => {
    const rows = oneEventADay([event("a", 6, "noticeOfFilingStart", "Notice posted"), event("a", 6, "sundayAdFirst", "1st Sunday ad")]);
    expect(rows).toHaveLength(2);
  });
});
