import { describe, expect, it } from "vitest";

import { filedDay, linkedLines, uscisAsks } from "@/lib/uscis/accountAsks";
import type { PastedCase } from "@/lib/uscis/pastedInput";

const TODAY = "2026-12-30";
type Over = Omit<Partial<PastedCase>, "read"> & { codes?: [string, string][]; receivedOn?: string | null; status?: string };
function pasted({ codes = [], receivedOn = null, status, ...over }: Over = {}): PastedCase {
  return {
    receipt: null, form: "I-485", touched: null, office: null, estimate: null, requests: [], letters: [],
    read: { receipt: null, formLabel: "I-485", form: null, center: null, receivedOn, updates: codes.map(([on, code]) => ({ on, code })), status: status ?? null },
    ...over,
  };
}
const kind = (o: Over) => uscisAsks(pasted(o), TODAY)?.kind;

describe("what USCIS wants from the person", () => {
  it("an open request for evidence comes before everything, with its day, and says when that day has passed", () => {
    const letters = [{ on: "2026-12-01", title: "Appointment Scheduled", appointmentOn: "2027-01-10" }];
    expect(uscisAsks(pasted({ letters, requests: [{ dueOn: "2027-02-01", answered: false }] }), TODAY)).toMatchObject({ kind: "evidence", headline: "Send the evidence USCIS asked for" });
    expect(uscisAsks(pasted({ requests: [{ dueOn: "2027-02-01", answered: false }] }), TODAY)!.line).toContain("February 1, 2027");
    expect(uscisAsks(pasted({ requests: [{ dueOn: "2026-12-01", answered: false }] }), TODAY)!.line).toContain("which has passed");
    // Due today still counts: it isn't past.
    expect(uscisAsks(pasted({ requests: [{ dueOn: TODAY, answered: false }] }), TODAY)!.line).not.toContain("passed");
  });

  it("of two open requests, the one due first leads, and one with no day never hides one that has a day", () => {
    const requests = [{ dueOn: null, answered: false }, { dueOn: "2027-03-01", answered: false }, { dueOn: "2027-01-15", answered: false }];
    expect(uscisAsks(pasted({ requests }), TODAY)!.line).toContain("January 15, 2027");
  });

  it("a request's code with no answer after it says to look for the letter; an answer after it closes it", () => {
    expect(kind({ codes: [["2026-11-01", "IKA"]] })).toBe("evidence");
    expect(kind({ codes: [["2026-11-01", "IKA"], ["2026-11-20", "HA"]] })).toBe("nothing");
    expect(kind({ codes: [["2026-11-01", "HA"], ["2026-11-20", "IKA"]] })).toBe("evidence");
    // The account's own list says it was answered: the code before it isn't open.
    expect(kind({ codes: [["2026-11-01", "IKA"]], requests: [{ dueOn: null, answered: true }] })).toBe("nothing");
  });

  it("the next appointment, today's included; a past one asks for nothing", () => {
    const at = (appointmentOn: string) => [{ on: "2026-12-01", title: "Appointment Scheduled", appointmentOn }];
    expect(uscisAsks(pasted({ letters: at("2027-01-10") }), TODAY)).toMatchObject({ kind: "appointment", headline: "Go to your appointment on January 10, 2027" });
    expect(kind({ letters: at(TODAY) })).toBe("appointment");
    expect(kind({ letters: at("2026-12-29") })).toBe("nothing");
  });

  it("a decision is only what USCIS's own words say, and a denial never reads as nothing to do", () => {
    expect(kind({ status: "Case Was Approved" })).toBe("approved");
    expect(kind({ status: "Case Was Denied" })).toBe("denied");
    expect(kind({ codes: [["2026-12-01", "IEA"]] })).toBe("approved");
    // Seen with approvals, and in no USCIS list: never called one.
    expect(kind({ codes: [["2026-12-01", "H008"]] })).toBe("watch");
  });

  it("says nothing at all when the paste held no case, updates, status, letters or requests", () => {
    expect(uscisAsks({ ...pasted(), read: null }, TODAY)).toBeNull();
  });
});

describe("the day a case was filed", () => {
  it("the account's received day, else the day of its receipt notice, else none", () => {
    expect(filedDay(pasted({ receivedOn: "2026-03-01", codes: [["2026-03-04", "IAF"]] }))).toBe("2026-03-01");
    expect(filedDay(pasted({ codes: [["2026-04-01", "FTA0"], ["2026-03-04", "IAF"]] }))).toBe("2026-03-04");
    expect(filedDay(pasted({ codes: [["2026-04-01", "FTA0"]] }))).toBeNull();
  });
});

describe("cases that rest on each other", () => {
  it("names only the pairs that are both there and both still open", () => {
    const [i485, i140, ead] = [pasted(), pasted({ form: "I-140" }), pasted({ form: "I-765" })];
    expect(linkedLines([i485], TODAY)).toEqual([]);
    expect(linkedLines([i485, i140, ead], TODAY)).toHaveLength(2);
    expect(linkedLines([i485, { ...i140, read: { ...i140.read!, status: "Case Was Approved" } }], TODAY)).toEqual([]);
  });
});
