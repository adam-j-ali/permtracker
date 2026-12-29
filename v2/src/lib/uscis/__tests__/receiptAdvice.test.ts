import { describe, expect, it } from "vitest";

import { receiptAdvice } from "../receiptAdvice";
import { whatToDoFor } from "../formNext";
import { whatToDo } from "../statusGroups";

const DENIED = { form: "I-140", status: "Case Was Denied", usc_on: "2026-12-10" };

describe("the last day after a denial, on a typed receipt", () => {
  it("counts 30 days from USCIS's own date, and 33 when the decision was mailed", () => {
    // Day 30 is Saturday, January 9, and day 33 Tuesday, January 12: a last day on a weekend moves to the Monday.
    const line = receiptAdvice(DENIED, "2026-12-28");
    expect(line).toContain("The last day to appeal or file a motion is January 11, 2027, or January 12, 2027 if USCIS mailed the decision");
  });

  it("says it's over only once the mailed count has passed", () => {
    expect(receiptAdvice(DENIED, "2027-01-12")).toContain("The last day to");
    expect(receiptAdvice(DENIED, "2027-01-13")).toContain("ended on January 12, 2027");
  });

  it("names the hearing for a naturalization case", () => {
    expect(receiptAdvice({ ...DENIED, form: "N-400" }, "2026-12-28")).toContain("ask for a hearing (Form N-336)");
  });

  it("keeps the status's own line without USCIS's date, for a form with nothing to file, or under another wording", () => {
    const plain = whatToDo("Case Was Denied");
    expect(plain).not.toContain("last day");
    expect(receiptAdvice({ ...DENIED, usc_on: null }, "2026-12-28")).toBe(whatToDoFor(DENIED.form, "Case Was Denied"));
    expect(receiptAdvice({ ...DENIED, form: "I-821D" }, "2026-12-28")).toBe(whatToDoFor("I-821D", "Case Was Denied"));
    expect(receiptAdvice({ ...DENIED, form: "I-589" }, "2026-12-28")).toBe(whatToDoFor("I-589", "Case Was Denied"));
    expect(receiptAdvice({ ...DENIED, form: null }, "2026-12-28")).toBe(plain);
    expect(receiptAdvice({ ...DENIED, status: "Case Was Terminated" }, "2026-12-28")).toBe(whatToDo("Case Was Terminated"));
  });
});

describe("a card that should have come by now", () => {
  const CARD = { form: "I-485", status: "Card Was Produced", usc_on: "2026-11-28" };

  it("stops saying to watch the mail once 30 days have passed", () => {
    expect(receiptAdvice(CARD, "2026-12-28")).toBe(whatToDo(CARD.status));
    expect(receiptAdvice(CARD, "2026-12-29")).toContain("USPS tracking number");
  });
});

describe("the last day to answer a request, on a typed receipt", () => {
  const ASKED = { form: "I-485", status: "Request for Additional Evidence Was Sent", usc_on: "2026-11-02" };

  it("gives the longest the rules allow: 87 days by mail, or 33 for an N-400 and a notice of intent to deny", () => {
    // 87 days after Nov 2 is Thursday, January 28; 33 days after it is Saturday, December 5, so Monday the 7th.
    expect(receiptAdvice(ASKED, "2026-12-28")).toContain("can't be later than January 28, 2027");
    expect(receiptAdvice({ ...ASKED, form: "N-400" }, "2026-12-01")).toContain("can't be later than December 7, 2026");
    expect(receiptAdvice({ ...ASKED, status: "Notice of Intent to Deny Was Sent" }, "2026-12-01")).toContain("December 7, 2026");
  });

  it("stops telling someone to answer once that day has passed", () => {
    expect(receiptAdvice(ASKED, "2027-01-28")).toContain("Answer by the deadline");
    expect(receiptAdvice(ASKED, "2027-01-29")).toContain("could be due was January 28, 2027");
  });
});
