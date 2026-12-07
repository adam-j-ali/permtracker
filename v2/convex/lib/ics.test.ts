import { describe, expect, it } from "vitest";

import { icsCalendar, icsFold, icsText } from "./ics";

describe("icsCalendar", () => {
  it("writes each event all day, with its own id, and a reminder only when asked", () => {
    // Arrange
    const events = [
      { uid: "c1-pwd_expiration@permtracker.app", date: "2027-06-30", summary: "PWD expires: Acme, Inc.", description: "Line one\nLine two" },
      { uid: "c1-i140@permtracker.app", date: "2027-01-31", summary: "I-140 deadline", description: "x", alarm: { days: 7, text: "In a week" } },
    ];
    // Act
    const ics = icsCalendar({ prodId: "-//PERM Tracker//Case calendar//EN", name: "PERM Tracker: Acme", stampUtc: "20261207T190000Z", events });
    const lines = ics.split("\r\n");
    // Assert
    expect(lines[0]).toBe("BEGIN:VCALENDAR");
    expect(lines).toContain("X-WR-CALNAME:PERM Tracker: Acme");
    expect(lines).toContain("DTSTART;VALUE=DATE:20270630");
    expect(lines).toContain("DTEND;VALUE=DATE:20270701");
    expect(lines).toContain("SUMMARY:PWD expires: Acme\\, Inc.");
    expect(lines).toContain("DESCRIPTION:Line one\\nLine two");
    expect(lines.filter((l) => l === "BEGIN:VALARM")).toHaveLength(1);
    expect(lines).toContain("TRIGGER:-P7D");
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });

  it("folds a long line at 75 octets and escapes the text characters", () => {
    expect(icsText("a;b,c\\d")).toBe("a\\;b\\,c\\\\d");
    const folded = icsFold(`DESCRIPTION:${"é".repeat(60)}`);
    for (const part of folded.split("\r\n ")) expect(new TextEncoder().encode(part).length).toBeLessThanOrEqual(75);
  });
});
