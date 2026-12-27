import { describe, expect, it } from "vitest";

import { doNowOf, roadDeadlines } from "../doNow";

const TODAY = "2026-12-14";
const ask = (kind: "now" | "later") =>
  ({ step: "i485", form: "I-485", kind: "answer", answer: kind === "now" ? { kind, cutoff: "2026-06-01" } : { kind, cutoff: "2026-06-01", from: "2027-02-01", days: 49 }, offices: [], published: "2026-12-09" }) as never;

describe("To do now: the one thing to do on the person's own road", () => {
  it("names the soonest open deadline with its day, and skips an answered or past one", () => {
    const c = {
      _id: "c1",
      eta9089CertificationDate: "2026-07-01",
      rfeEntries: [
        { responseDueDate: "2026-12-20", responseSubmittedDate: "2026-12-10" },
        { responseDueDate: "2026-12-01" },
        { responseDueDate: "2026-12-26" },
      ],
    };
    expect(doNowOf(c, TODAY, [], false)).toEqual({
      label: "Answer USCIS's request for evidence by December 26, 2026, in 12 days",
      href: "/cases/c1",
    });
  });

  it("names the I-485 when the request is on the I-485, and only then", () => {
    const c = {
      _id: "c1",
      rfeEntries: [
        { form: "I-485", responseDueDate: "2026-12-20" },
        { form: "I-140", responseDueDate: "2026-12-26" },
      ],
    };
    expect(roadDeadlines(c, TODAY).map((d) => d.what)).toEqual([
      "Answer USCIS's request for evidence on your I-485",
      "Answer USCIS's request for evidence",
    ]);
    expect(doNowOf(c, TODAY, [], false)?.label).toBe("Answer USCIS's request for evidence on your I-485 by December 20, 2026, in 6 days");
  });

  it("names the work permit or the travel document in plain words, each on its own day", () => {
    const c = {
      _id: "c1",
      rfeEntries: [
        { form: "I-765", responseDueDate: "2026-12-20" },
        { form: "I-131", responseDueDate: "2026-12-20" },
      ],
    };
    expect(roadDeadlines(c, TODAY).map((d) => d.what)).toEqual([
      "Answer USCIS's request for evidence on your work permit (I-765)",
      "Answer USCIS's request for evidence on your travel document (I-131)",
    ]);
  });

  it("asks for the I-140 before the certification runs out", () => {
    expect(doNowOf({ _id: "c1", eta9089CertificationDate: "2026-09-01" }, TODAY, [], false)?.label).toMatch(/^File your I-140 by February 2[67], 2027, in \d+ days$/);
    expect(doNowOf({ _id: "c1", eta9089CertificationDate: "2026-09-01", i140FilingDate: "2026-10-01" }, TODAY, [], false)).toBeNull();
  });

  it("with no deadline: asking USCIS once the case is past normal processing, then filing the I-485 once USCIS takes one", () => {
    const open = { _id: "c1", i485OpensOn: TODAY };
    expect(doNowOf({ _id: "c1" }, TODAY, [ask("now")], true)).toEqual({ label: "You can ask USCIS about your I-485 now", href: "/tools/uscis-case-inquiry" });
    expect(doNowOf({ ...open, greenCardPath: "adjustment" }, TODAY, [ask("later")], true)).toEqual({ label: "You can file your I-485 now", href: "/cases/c1" });
    expect(doNowOf(open, TODAY, [ask("later")], true)?.label).toBe("If you're in the United States, you can file your I-485 now");
    expect(doNowOf({ ...open, i485OpensOn: "2027-01-01" }, TODAY, [], true)?.label).toBe("If you're in the United States, you can file your I-485 from January 1, 2027");
    expect(doNowOf({ ...open, i485FilingDate: "2026-11-01" }, TODAY, [ask("later")], true)).toBeNull();
    expect(doNowOf({ ...open, i485OpensOn: null }, TODAY, [], true)).toBeNull();
    expect(doNowOf(open, TODAY, [], false), "the petition isn't approved yet").toBeNull();
  });

  it("an immediate relative has no line, so an approved petition is enough", () => {
    expect(doNowOf({ _id: "c1", caseBasis: "family", familyCategory: "IR" }, TODAY, [], true)?.label).toBe("If you're in the United States, you can file your I-485 now");
    expect(doNowOf({ _id: "c1", caseBasis: "family", familyCategory: "F2A" }, TODAY, [], true)).toBeNull();
  });

  it("never tells a consular case to file an I-485, whether it chose the path or holds NVC's dates", () => {
    expect(doNowOf({ _id: "c1", i485OpensOn: TODAY, greenCardPath: "consular" }, TODAY, [], true)).toBeNull();
    expect(doNowOf({ _id: "c1", i485OpensOn: TODAY, nvcReceivedDate: "2026-10-01" } as never, TODAY, [], true)).toBeNull();
  });

  it("gives a denied PERM its 30 days to ask for review, the 30th day kept as it falls, and nothing once that day has passed", () => {
    // Arrange: denied Nov 30 2026, so the 30th day is Dec 30 2026 (a Wednesday, never moved)
    const denied = { _id: "c1", eta9089FilingDate: "2025-07-19", eta9089DenialDate: "2026-11-30" };
    // Act and Assert
    expect(doNowOf(denied, TODAY, [], false)).toEqual({
      label: "Your employer can ask DOL to reconsider your PERM by December 30, 2026, in 16 days",
      href: "/cases/c1",
    });
    expect(roadDeadlines(denied, "2026-12-31")).toEqual([]);
    // Reconsideration asked: nothing is due until DOL answers it.
    expect(roadDeadlines({ ...denied, eta9089ReconsiderationDate: "2026-12-05" }, TODAY)).toEqual([]);
    // Reconsideration upheld the denial on Dec 10: BALCA by Jan 9 2027.
    expect(roadDeadlines({ ...denied, eta9089ReconsiderationDate: "2026-12-05", eta9089ReconsiderationDeniedDate: "2026-12-10" }, TODAY)).toEqual([
      { due: "2027-01-09", what: "Your employer can ask BALCA to review your PERM" },
    ]);
    // Certified after all: the certification ends the denial path.
    expect(roadDeadlines({ ...denied, eta9089CertificationDate: "2026-12-12", i140FilingDate: "2026-12-13" }, TODAY)).toEqual([]);
  });
});

describe("DOL's audit, read as the rest of the app reads it (openAudit)", () => {
  const audited = { _id: "c1", eta9089AuditDate: "2026-12-01" };

  it("names the answer's day: 30 days from the letter, or the day typed", () => {
    expect(roadDeadlines(audited, TODAY)).toEqual([{ due: "2026-12-31", what: "Your employer has to answer DOL's audit" }]);
    expect(doNowOf({ ...audited, eta9089AuditDueDate: "2027-01-20" }, TODAY, [], false)?.label).toBe("Your employer has to answer DOL's audit by January 20, 2027, in 37 days");
  });

  it("says a letter also logged as a request once, and keeps another request beside it", () => {
    const same = { ...audited, rfiEntries: [{ responseDueDate: "2026-12-31" }, { responseDueDate: "2026-12-20" }] };
    expect(roadDeadlines(same, TODAY).map((d) => [d.due, d.what])).toEqual([
      ["2026-12-20", "Your employer has to answer DOL's request for information"],
      ["2026-12-31", "Your employer has to answer DOL's audit"],
    ]);
  });

  it("goes once it's answered, on either entry, once DOL decided, and once the day passed", () => {
    expect(roadDeadlines({ ...audited, eta9089AuditResponseDate: "2026-12-10" }, TODAY)).toEqual([]);
    expect(roadDeadlines({ ...audited, rfiEntries: [{ responseDueDate: "2026-12-31", responseSubmittedDate: "2026-12-09" }] }, TODAY)).toEqual([]);
    expect(roadDeadlines({ ...audited, eta9089CertificationDate: "2026-12-12", i140FilingDate: "2026-12-13" }, TODAY)).toEqual([]);
    expect(roadDeadlines({ ...audited, eta9089AuditDate: "2026-11-01" }, TODAY)).toEqual([]);
  });

  it("puts a deadline before two dates that can't both be right, and those before anything counted from them", () => {
    const clash = "Certified (Aug 20, 2026) is before Filed (Sep 1, 2026)";
    const due = { _id: "c1", rfeEntries: [{ responseDueDate: "2026-12-20" }] };
    expect(doNowOf(due, TODAY, [], false, clash)?.label).toMatch(/^Answer USCIS's request for evidence/);
    expect(doNowOf({ _id: "c1" }, TODAY, [], true, clash)).toEqual({ label: `Fix a date on this case: ${clash}`, href: "/cases/c1" });
  });
});
