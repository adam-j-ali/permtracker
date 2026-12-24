import { filingRejected } from "@/lib/uscis/statusGroups";
import { describe, expect, it } from "vitest";
import { askingLines, STATUSES_WITH_OWN_LINE, statusAnchor, USCIS_STATUS_GROUPS, whatToDo } from "@/lib/uscis/statusGroups";

const TITLES = USCIS_STATUS_GROUPS.flatMap((g) => g.titles);

describe("what to do at each USCIS status", () => {
  it("never says nothing is due at a status that asks something of the person", () => {
    const asks = TITLES.filter((t) => /was scheduled|fee notice|issue with payment|no one appeared|returned to uscis because|undeliverable|reminder notice|clock was stopped/i.test(t));
    expect(asks.length).toBeGreaterThan(8);
    for (const t of asks) {
      expect(whatToDo(t), t).not.toMatch(/nothing is due|watch the mail for the approval/i);
    }
  });

  it("tells a missed appointment, a fee and a payment problem apart from a case that's only waiting", () => {
    expect(whatToDo("Case Was Updated To Show That No One Appeared for In-Person Processing")).toMatch(/contact uscis right away/i);
    expect(whatToDo("Immigration Parole Fee Notice Issued")).toMatch(/before the deadline on the notice/i);
    expect(whatToDo("Issue with Payment")).toMatch(/contact center/i);
    expect(whatToDo("Case Was Received")).toMatch(/nothing is due/i);
  });

  it("gives every listed status a line, and no line to a status that isn't listed", () => {
    for (const t of TITLES) expect(whatToDo(t), t).toBeTruthy();
    expect(whatToDo("Not A USCIS Status")).toBeNull();
    for (const t of STATUSES_WITH_OWN_LINE) expect(TITLES, t).toContain(t);
    const shown = USCIS_STATUS_GROUPS.flatMap((g) => askingLines(g.titles).flatMap((a) => a.titles));
    expect([...shown].sort()).toEqual([...STATUSES_WITH_OWN_LINE].sort());
    expect(new Set(TITLES.map(statusAnchor)).size).toBe(new Set(TITLES).size);
  });
});

describe("a filing USCIS sent back", () => {
  it("is said of the filing's own rejection, never of an attorney's form", () => {
    expect(filingRejected("Case Was Rejected")).toBe(true);
    expect(filingRejected("case rejected because i sent an incorrect fee")).toBe(true);
    expect(filingRejected("Form G-28 Was Rejected Because It Was Improperly Filed")).toBe(false);
    expect(filingRejected("Case Was Denied")).toBe(false);
    expect(filingRejected(undefined)).toBe(false);
  });
});
