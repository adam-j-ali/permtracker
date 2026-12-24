/**
 * A request for evidence on the person's own I-485, work permit or travel document: saved as an entry naming its form,
 * every other entry kept as it was, and its dates judged against that form's own filing in plain words.
 */
import { describe, expect, it } from "vitest";

import {
  removingStepRfe,
  savingStepRfe,
  stepRfeDoubt,
  stepRfeFiledOn,
  stepRfeLatest,
  stepRfeOf,
  stepRfeOffered,
  stepRfePending,
  stepRfeProblems,
  stepSentChoices,
  type StepRfeDraft,
} from "../stepRfe";

const PETITION = { id: "p1", title: "Ability to pay", notes: "Tax returns", receivedDate: "2026-02-01", responseDueDate: "2026-04-28", createdAt: 1 };
const draft: StepRfeDraft = { receivedDate: "2026-09-01", responseDueDate: "2026-11-26", responseSubmittedDate: null };
const TODAY = "2026-12-14";

describe("saving an I-485 request for evidence", () => {
  it("adds one naming the I-485 and keeps the petition's entry exactly as it was", () => {
    const saved = savingStepRfe([PETITION], "I-485", null, draft, { newId: "r1", now: 5 });
    expect(saved).toEqual([PETITION, { id: "r1", receivedDate: "2026-09-01", responseDueDate: "2026-11-26", createdAt: 5, form: "I-485" }]);
    expect(stepRfeOf(saved, "I-485")?.id).toBe("r1");
  });

  it("changes only the I-485 entry it names, clears an answer taken out, and never edits or removes the petition's", () => {
    const one = savingStepRfe([PETITION], "I-485", null, { ...draft, responseSubmittedDate: "2026-10-01" }, { newId: "r1", now: 5 });
    const cleared = savingStepRfe(one, "I-485", "r1", draft, { newId: "unused", now: 9 });
    expect(cleared[1]).toEqual({ id: "r1", receivedDate: "2026-09-01", responseDueDate: "2026-11-26", createdAt: 5, form: "I-485" });
    expect(savingStepRfe(one, "I-485", "p1", draft, { newId: "r2", now: 9 })[0]).toEqual(PETITION);
    expect(removingStepRfe(one, "I-485", "p1")).toEqual(one);
    expect(removingStepRfe(one, "I-485", "r1")).toEqual([PETITION]);
  });

  it("never reads the petition's request as the I-485's", () => {
    expect(stepRfeOf([PETITION, { ...PETITION, id: "p2", form: "I-140" }], "I-485")).toBeNull();
  });
});

describe("an I-485 request's dates, in plain words, each on its own question", () => {
  const problems = (d: Partial<typeof draft>, filed: string | null) =>
    stepRfeProblems("I-485", { ...draft, ...d }, filed, TODAY).map((p) => [p.question, p.message]);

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

describe("a request on the petition", () => {
  it("reads and edits an entry that names no form, keeping its notes, and leaves every other form's alone", () => {
    const both = savingStepRfe([PETITION], "I-485", null, draft, { newId: "r1", now: 5 });
    expect(stepRfeOf(both, "I-140")?.id).toBe("p1");
    const saved = savingStepRfe(both, "I-140", "p1", { ...draft, responseSubmittedDate: "2026-10-01" }, { newId: "unused", now: 9 });
    expect(saved).toEqual([{ ...PETITION, receivedDate: "2026-09-01", responseDueDate: "2026-11-26", responseSubmittedDate: "2026-10-01", form: "I-140" }, both[1]]);
    expect(removingStepRfe(both, "I-140", "r1")).toEqual(both);
    expect(removingStepRfe(both, "I-140", "p1")).toEqual([both[1]]);
  });

  it("is judged against the petition's own filing, and added only while it's undecided", () => {
    expect(stepRfeProblems("I-140", draft, stepRfeFiledOn("I-140", { i140FilingDate: "2026-09-05" }), TODAY).map((p) => p.message)).toEqual([
      "Your petition was filed on September 5, 2026. A request for evidence comes after that day, so check the date on the notice.",
    ]);
    expect(stepRfePending("I-140", { i140ReceiptNumber: "IOE0000000012" })).toBe(true);
    expect(stepRfePending("I-140", { i140FilingDate: "2026-01-10", i140ApprovalDate: "2026-05-01" })).toBe(false);
    expect(stepRfePending("I-140", { i130FilingDate: "2026-01-10" })).toBe(false);
  });
});

describe("a request on the work permit or the travel document", () => {
  it("is its own entry beside the I-485's, each found, changed and removed by its form alone", () => {
    const both = savingStepRfe(savingStepRfe([PETITION], "I-485", null, draft, { newId: "r1", now: 5 }), "I-765", null, draft, { newId: "r2", now: 6 });
    const all = savingStepRfe(both, "I-131", null, draft, { newId: "r3", now: 7 });
    expect(all.map((e) => [e.id, e.form])).toEqual([["p1", undefined], ["r1", "I-485"], ["r2", "I-765"], ["r3", "I-131"]]);
    expect(stepRfeOf(all, "I-765")?.id).toBe("r2");
    expect(stepRfeOf(all, "I-131")?.id).toBe("r3");
    expect(removingStepRfe(all, "I-765", "r1")).toEqual(all);
    expect(removingStepRfe(all, "I-765", "r2").map((e) => e.id)).toEqual(["p1", "r1", "r3"]);
  });

  it("is judged against its own form's filing, an OPT case's I-765 by the OPT filing", () => {
    const c = { i485FilingDate: "2026-01-10", eadFilingDate: "2026-09-05", apFilingDate: "2026-03-01" };
    expect(stepRfeFiledOn("I-765", c)).toBe("2026-09-05");
    expect(stepRfeFiledOn("I-131", c)).toBe("2026-03-01");
    expect(stepRfeFiledOn("I-765", { optFilingDate: "2026-04-02" })).toBe("2026-04-02");
    expect(stepRfeFiledOn("I-131", { i485FilingDate: "2026-01-10" })).toBeNull();
    // Filed September 5, the request dated September 1: refused for the work permit, fine for the travel document.
    expect(stepRfeProblems("I-765", draft, stepRfeFiledOn("I-765", c), TODAY).map((p) => p.message)).toEqual([
      "Your work permit application (I-765) was filed on September 5, 2026. A request for evidence comes after that day, so check the date on the notice.",
    ]);
    expect(stepRfeProblems("I-131", draft, stepRfeFiledOn("I-131", c), TODAY)).toEqual([]);
  });

  it("can be added only while its form is filed and undecided", () => {
    expect(stepRfePending("I-765", {})).toBe(false);
    expect(stepRfePending("I-765", { i485FilingDate: "2026-01-10" })).toBe(false);
    expect(stepRfePending("I-765", { eadReceiptNumber: "IOE0000000012" })).toBe(true);
    expect(stepRfePending("I-765", { eadFilingDate: "2026-01-10", eadApprovalDate: "2026-05-01" })).toBe(false);
    expect(stepRfePending("I-765", { optFilingDate: "2026-01-10" })).toBe(true);
    expect(stepRfePending("I-765", { optFilingDate: "2026-01-10", optDenialDate: "2026-05-01" })).toBe(false);
    expect(stepRfePending("I-131", { apFilingDate: "2026-01-10", apReceivedDate: "2026-05-01" })).toBe(false);
  });
});

describe("a request on an H-1B's or H-2's own petition", () => {
  const H1B = { caseType: "h1b", h1bFilingDate: "2026-08-03" };

  it("is offered on those cases alone, while an O-1's I-129 stays off", () => {
    expect(stepRfeOffered("I-129", H1B)).toBe(true);
    expect(stepRfeOffered("I-129", { caseType: "cw1" })).toBe(true);
    expect(stepRfeOffered("I-129", { caseBasis: "o1" })).toBe(false);
    expect(stepRfeOffered("I-129")).toBe(false);
  });

  it("waits on the case's own petition days, never another kind's", () => {
    expect(stepRfePending("I-129", H1B)).toBe(true);
    expect(stepRfePending("I-129", { caseType: "h1b", o1FilingDate: "2026-08-03" })).toBe(false);
    expect(stepRfePending("I-129", { ...H1B, h1bApprovalDate: "2026-10-01" })).toBe(false);
    expect(stepRfePending("I-129", { ...H1B, h1bDenialDate: "2026-10-01" })).toBe(false);
    expect(stepRfePending("I-129", { caseType: "h2b", h2ReceiptNumber: "IOE0000000012" })).toBe(true);
    expect(stepRfePending("I-129", { caseType: "h2b", h2PetitionFilingDate: "2026-08-03", h2PetitionApprovalDate: "2026-10-01" })).toBe(false);
  });

  it("waits on an extension filed after the approval, since it's a new I-129", () => {
    const approved = { ...H1B, h1bApprovalDate: "2026-10-01" };
    expect(stepRfePending("I-129", { ...approved, h1bExtensionFilingDate: "2029-05-01" })).toBe(true);
    expect(stepRfePending("I-129", { ...approved, h1bExtensionFilingDate: "2026-09-01" })).toBe(false);
  });

  it("offers another once the last one is answered, and none while one is open", () => {
    const one = savingStepRfe([], "I-129", null, draft, { newId: "r1", now: 5 });
    expect(stepSentChoices("I-129", { ...H1B, rfeEntries: one })).toEqual([]);
    expect(stepSentChoices("I-129", { ...H1B, rfeEntries: [{ ...one[0], responseSubmittedDate: "2026-10-01" }] })).toEqual(["rfe"]);
  });

  it("judges the day it came against that petition's filing", () => {
    expect(stepRfeProblems("I-129", { ...draft, receivedDate: "2026-08-03" }, stepRfeFiledOn("I-129", H1B), TODAY).map((p) => p.message)).toEqual([
      "Your I-129 petition was filed on August 3, 2026. A request for evidence comes after that day, so check the date on the notice.",
    ]);
  });
});

describe("the latest day an answer can be due", () => {
  // September 1, 2026 plus 84 days and 3 for mail is Friday, November 27; from September 2 it's Saturday the 28th, so Monday the 30th.
  it("is twelve weeks and three days for mail, moved off a weekend", () => {
    expect(stepRfeLatest({ receivedDate: "2026-09-01" })).toBe("2026-11-27");
    expect(stepRfeLatest({ receivedDate: "2026-09-02" })).toBe("2026-11-30");
    expect(stepRfeLatest({ receivedDate: "" })).toBeNull();
  });

  it("is thirty days on a notice of intent to deny, and has no limit on one to revoke", () => {
    // September 1 plus 33 is Sunday, October 4, so Monday the 5th.
    expect(stepRfeLatest({ receivedDate: "2026-09-01" }, "deny")).toBe("2026-10-05");
    expect(stepRfeLatest({ receivedDate: "2026-09-01" }, "revoke")).toBeNull();
  });

  it("questions a later day and says nothing on the last one", () => {
    expect(stepRfeDoubt({ ...draft, responseDueDate: "2026-11-27" })).toBeNull();
    expect(stepRfeDoubt({ ...draft, responseDueDate: "2026-11-28" })).toBe(
      "USCIS can't give longer than November 27, 2026 on a notice dated September 1, 2026. Check both days on the notice, then save again if they're right.",
    );
  });
});
