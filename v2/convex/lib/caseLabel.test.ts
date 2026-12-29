import { describe, expect, it } from "vitest";
import { caseGonePhrase, caseGoneWords, caseInSentence, caseOneLine, caseSubtitle, caseTitle, duplicateKey, duplicateParts, givenNameOf, personKey, whoseCaseTitle, shownWorker } from "./caseLabel";

const full = { employerName: "Acme Corp", positionTitle: "Engineer", beneficiaryIdentifier: "J.D." };

describe("caseTitle", () => {
  it("names a case by its employer first", () => {
    expect(caseTitle(full)).toBe("Acme Corp");
  });

  it("falls back to the person, then the DOL number, then the words given", () => {
    expect(caseTitle({ employerName: "", beneficiaryIdentifier: "J.D." })).toBe("J.D.");
    expect(caseTitle({ employerName: " ", caseNumber: "G-100-26001-123456" })).toBe("G-100-26001-123456");
    expect(caseTitle({ employerName: "" })).toBe("Your case");
    expect(caseTitle({}, "")).toBe("");
    expect(caseTitle({ employerName: "", caseType: "h1b" })).toBe("Your H-1B");
    expect(caseTitle({ employerName: "", caseType: "green-card" })).toBe("Your case");
  });

  it("reads null and missing parts as absent", () => {
    expect(caseTitle({ employerName: null, positionTitle: null })).toBe("Your case");
  });
});

describe("caseSubtitle", () => {
  it("carries the job and the person under an employer", () => {
    expect(caseSubtitle(full)).toBe("Engineer, J.D.");
  });

  it("never repeats what the title already says", () => {
    expect(caseSubtitle({ employerName: "", positionTitle: "Engineer", beneficiaryIdentifier: "J.D." })).toBe("Engineer");
    expect(caseSubtitle({ employerName: "", beneficiaryIdentifier: "J.D." })).toBe("");
  });

  it("is empty when there is nothing else to say", () => {
    expect(caseSubtitle({})).toBe("");
  });
});

describe("caseOneLine", () => {
  it("joins the title and the subtitle", () => {
    expect(caseOneLine(full)).toBe("Acme Corp, Engineer, J.D.");
    expect(caseOneLine({ positionTitle: "Engineer" })).toBe("Your case, Engineer");
    expect(caseOneLine({})).toBe("Your case");
  });
});

describe("caseInSentence", () => {
  it("names the person at the employer", () => {
    expect(caseInSentence(full, "your case")).toBe("J.D. at Acme Corp");
  });

  it("drops the half that's missing", () => {
    expect(caseInSentence({ beneficiaryIdentifier: "J.D." }, "your case")).toBe("J.D.");
    expect(caseInSentence({ employerName: "Acme Corp", positionTitle: "Engineer" }, "your case")).toBe("Engineer at Acme Corp");
    expect(caseInSentence({ employerName: "Acme Corp", beneficiaryIdentifier: "[NEEDS ENTRY]" }, "your case")).toBe("Acme Corp");
    expect(caseInSentence({ employerName: "Acme Corp" }, "your case")).toBe("Acme Corp");
    expect(caseInSentence({ positionTitle: "Engineer" }, "your case")).toBe("Engineer");
    expect(caseInSentence({}, "your case")).toBe("your case");
  });
});

describe("a case its owner named", () => {
  const named = { ...full, roadName: " Mom's green card " };

  it("goes by that name first, trimmed, with the rest under it", () => {
    expect(caseTitle(named)).toBe("Mom's green card");
    expect(caseSubtitle(named)).toBe("Engineer, Acme Corp, J.D.");
    expect(caseInSentence(named, "your case")).toBe("Mom's green card");
    expect(givenNameOf(named)).toEqual({ roadName: "Mom's green card" });
  });

  it("falls back as before when the name is blank, missing or not text", () => {
    for (const roadName of ["", "  ", undefined, null, 7]) {
      expect(caseTitle({ ...full, roadName })).toBe("Acme Corp");
      expect(caseInSentence({ ...full, roadName }, "your case")).toBe("J.D. at Acme Corp");
      expect(givenNameOf({ roadName })).toEqual({});
    }
  });

  it("names a spouse's and a child's case too, and keeps its own capital inside a sentence", () => {
    expect(whoseCaseTitle({ householdRole: "spouse", roadName: "Omar's card" })).toBe("Omar's card");
    expect(whoseCaseTitle({ householdRole: "child", roadName: "Omar's card" })).toBe("Omar's card");
    expect(whoseCaseTitle({ householdRole: "spouse" })).toBe("Your spouse's case");
    expect(whoseCaseTitle({ householdRole: "child", roadName: "" })).toBe("Your child's case");
    expect(caseGonePhrase({ householdRole: "spouse", roadName: "Omar's card" })).toBe("Omar's card");
    expect(caseGoneWords({ householdRole: "spouse", roadName: "Omar's card" })).toBe("Omar's card");
    expect(caseGonePhrase({ householdRole: "spouse" })).toBe("your spouse's case");
  });
});

describe("duplicateKey", () => {
  it("keys a case by its employer and person", () => {
    expect(duplicateKey({ employerName: " Acme ", beneficiaryIdentifier: "J.D." })).toBe("acme|j.d.");
  });

  it("has no key without an employer: two unnamed cases aren't the same case", () => {
    expect(duplicateKey({ employerName: "", beneficiaryIdentifier: "" })).toBeNull();
    expect(duplicateKey({ employerName: "  " })).toBeNull();
  });

  it("tells cases at one employer apart by job, number and day when no worker is named, and finds the same one again", () => {
    const row = { employerName: "Acme", beneficiaryIdentifier: "[NEEDS ENTRY]", positionTitle: "Engineer", eta9089CaseNumber: "G-100-26001-000001" };
    expect(duplicateKey({ ...row, eta9089CaseNumber: "G-100-26001-000002" })).not.toBe(duplicateKey(row));
    expect(duplicateKey({ ...row, positionTitle: "Analyst" })).not.toBe(duplicateKey(row));
    expect(duplicateKey({ ...row, eta9089FilingDate: "2026-01-02" })).not.toBe(duplicateKey(row));
    expect(duplicateKey({ ...row, employerName: "ACME ", beneficiaryIdentifier: "" })).toBe(duplicateKey(row));
    expect(duplicateKey(duplicateParts(row))).toBe(duplicateKey(row));
  });
});

describe("personKey", () => {
  it("keys a case by its person, without case or the spaces around the name", () => {
    expect(personKey("  Jane D. ")).toBe("jane d.");
    expect(personKey("JANE D.")).toBe(personKey("jane d."));
  });

  it("has no key without a person: two cases that name nobody aren't the same person", () => {
    expect(personKey("")).toBeNull();
    expect(personKey("   ")).toBeNull();
    expect(personKey(undefined)).toBeNull();
    expect(personKey(null)).toBeNull();
  });
});

describe("shownWorker", () => {
  it("reads the import's placeholder as Name needed and leaves a name as typed", () => {
    expect(shownWorker("[NEEDS ENTRY]")).toBe("Name needed");
    expect(shownWorker(" J.D. ")).toBe("J.D.");
    expect(shownWorker(undefined)).toBe("");
  });
});
