import { describe, expect, it } from "vitest";

import { doNowOf } from "../doNow";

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

  it("asks for the I-140 before the certification runs out", () => {
    expect(doNowOf({ _id: "c1", eta9089CertificationDate: "2026-09-01" }, TODAY, [], false)?.label).toMatch(/^File your I-140 by February 2[67], 2027, in \d+ days$/);
    expect(doNowOf({ _id: "c1", eta9089CertificationDate: "2026-09-01", i140FilingDate: "2026-10-01" }, TODAY, [], false)).toBeNull();
  });

  it("with no deadline: asking USCIS once the case is past normal processing, then filing the I-485 once the date is current", () => {
    expect(doNowOf({ _id: "c1" }, TODAY, [ask("now")], true)).toEqual({ label: "You can ask USCIS about your I-485 now", href: "/tools/uscis-case-inquiry" });
    expect(doNowOf({ _id: "c1" }, TODAY, [ask("later")], true)).toEqual({ label: "Your priority date is current: you can file your I-485", href: "/cases/c1" });
    expect(doNowOf({ _id: "c1", i485FilingDate: "2026-11-01" }, TODAY, [ask("later")], true)).toBeNull();
  });
});
