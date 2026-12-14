/**
 * A request for evidence on the person's own I-485: saved as an entry naming the I-485, every other entry kept as it
 * was, and its dates judged against the I-485's filing in plain words.
 */
import { describe, expect, it } from "vitest";

import { i485RfeOf, i485RfeProblems, removingI485Rfe, savingI485Rfe, type I485RfeDraft } from "../i485Rfe";

const PETITION = { id: "p1", title: "Ability to pay", notes: "Tax returns", receivedDate: "2026-02-01", responseDueDate: "2026-04-28", createdAt: 1 };
const draft: I485RfeDraft = { receivedDate: "2026-09-01", responseDueDate: "2026-11-26", responseSubmittedDate: null };
const TODAY = "2026-12-14";

describe("saving an I-485 request for evidence", () => {
  it("adds one naming the I-485 and keeps the petition's entry exactly as it was", () => {
    const saved = savingI485Rfe([PETITION], null, draft, { newId: "r1", now: 5 });
    expect(saved).toEqual([PETITION, { id: "r1", receivedDate: "2026-09-01", responseDueDate: "2026-11-26", createdAt: 5, form: "I-485" }]);
    expect(i485RfeOf(saved)?.id).toBe("r1");
  });

  it("changes only the I-485 entry it names, clears an answer taken out, and never edits or removes the petition's", () => {
    const one = savingI485Rfe([PETITION], null, { ...draft, responseSubmittedDate: "2026-10-01" }, { newId: "r1", now: 5 });
    const cleared = savingI485Rfe(one, "r1", draft, { newId: "unused", now: 9 });
    expect(cleared[1]).toEqual({ id: "r1", receivedDate: "2026-09-01", responseDueDate: "2026-11-26", createdAt: 5, form: "I-485" });
    expect(savingI485Rfe(one, "p1", draft, { newId: "r2", now: 9 })[0]).toEqual(PETITION);
    expect(removingI485Rfe(one, "p1")).toEqual(one);
    expect(removingI485Rfe(one, "r1")).toEqual([PETITION]);
  });

  it("never reads the petition's request as the I-485's", () => {
    expect(i485RfeOf([PETITION, { ...PETITION, id: "p2", form: "I-140" }])).toBeNull();
  });
});

describe("an I-485 request's dates, in plain words, each on its own question", () => {
  const problems = (d: Partial<typeof draft>, filed: string | null) =>
    i485RfeProblems({ ...draft, ...d }, filed, TODAY).map((p) => [p.question, p.message]);

  it("judges the day it came against the I-485's filing, never the I-140's", () => {
    expect(problems({}, "2026-03-01")).toEqual([]);
    expect(problems({}, null)).toEqual([]);
    expect(problems({}, "2026-09-01")).toEqual([
      ["receivedDate", "Your I-485 was filed on September 1, 2026. A request for evidence comes after that day, so check the date on the notice."],
    ]);
  });

  it("asks for both required days, and refuses a due date before the request or an answer before it or after today", () => {
    expect(problems({ receivedDate: "", responseDueDate: "" }, null)).toEqual([
      ["receivedDate", "Add the day the request came."],
      ["responseDueDate", "Add the due date printed on the notice."],
    ]);
    expect(problems({ responseDueDate: "2026-08-01" }, null)).toEqual([["responseDueDate", "The due date has to come after the day the request came."]]);
    expect(problems({ responseSubmittedDate: "2026-08-01" }, null)).toEqual([["responseSubmittedDate", "The day you answered can't be before the day the request came."]]);
    expect(problems({ responseSubmittedDate: "2026-12-15" }, null)).toEqual([["responseSubmittedDate", "The day you answered can't be after today."]]);
  });
});
