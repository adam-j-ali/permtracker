/**
 * When a request from USCIS or DOL stops waiting for an answer: answered, or its own form decided on or after the day it
 * came (openRequests.ts).
 */
import { describe, expect, it } from "vitest";

import { dolRequestsLeft, requestsLeft, rfeEnded, rfiEnded } from "./openRequests";
import { RFE_ENTRY_FORMS, type RfeEntryForm } from "./rfeForms";

const CAME = "2026-06-10";
const asked = (form?: RfeEntryForm, more: Record<string, unknown> = {}) => ({ id: "r1", ...(form ? { form } : {}), receivedDate: CAME, responseDueDate: "2026-09-02", ...more });

/** Every form's own decision days, with the kind of case that holds them. */
const DECIDED: [RfeEntryForm, object, string, string][] = [
  ["I-140", {}, "i140ApprovalDate", "i140DenialDate"],
  ["I-485", {}, "i485ApprovalDate", "i485DenialDate"],
  ["I-765", {}, "eadApprovalDate", "eadDenialDate"],
  ["I-765", { caseBasis: "opt" }, "optApprovalDate", "optDenialDate"],
  ["I-765", { caseBasis: "h4" }, "h4ApprovalDate", "h4DenialDate"],
  ["I-131", {}, "apApprovalDate", "apDenialDate"],
  ["I-129", { caseType: "h1b" }, "h1bApprovalDate", "h1bDenialDate"],
  ["I-129", { caseType: "h2b" }, "h2PetitionApprovalDate", "h2PetitionDenialDate"],
  ["I-129", { caseBasis: "o1" }, "o1ApprovalDate", "o1DenialDate"],
  ["I-130", { caseBasis: "family" }, "i130ApprovalDate", "i130DenialDate"],
  ["I-129F", { caseBasis: "k1" }, "k1ApprovalDate", "k1DenialDate"],
  ["N-400", { caseBasis: "n400" }, "n400ApprovalDate", "n400DenialDate"],
  ["I-751", { caseBasis: "i751" }, "i751ApprovalDate", "i751DenialDate"],
  ["I-821", { caseBasis: "tps" }, "i821ApprovalDate", "i821DenialDate"],
  ["I-821D", { caseBasis: "daca" }, "i821dApprovalDate", "i821dDenialDate"],
  ["I-730", { caseBasis: "asylum" }, "i730ApprovalDate", "i730DenialDate"],
];

describe("a request on a form", () => {
  it("covers every form a request can be on", () => {
    expect([...new Set(DECIDED.map(([form]) => form))].sort()).toEqual([...RFE_ENTRY_FORMS].sort());
  });

  it.each(DECIDED.flatMap(([form, kind, approved, denied]) => [approved, denied].map((field) => [form, field, kind] as const)))("%s ends with %s", (form, field, kind) => {
    for (const notice of [{}, { notice: "deny" }]) {
      const e = asked(form, notice);
      expect(rfeEnded(kind, e)).toBe(false);
      expect(rfeEnded({ ...kind, [field]: "2026-06-11" }, e)).toBe(true);
      // The day it came, and the day before: a decision older than the request leaves it open.
      expect(rfeEnded({ ...kind, [field]: CAME }, e)).toBe(true);
      expect(rfeEnded({ ...kind, [field]: "2026-06-09" }, e)).toBe(false);
    }
  });

  it("stays open when only another form is decided", () => {
    const c = { caseBasis: "family", i130ApprovalDate: "2026-07-01" };
    const left = requestsLeft(c, [asked("I-130"), asked("I-485", { id: "r2" })]);
    expect(left.map((e) => e.id)).toEqual(["r2"]);
  });

  it("naming no form is the petition's: the I-140's, or a family case's I-130's", () => {
    expect(rfeEnded({ i140ApprovalDate: "2026-07-01" }, asked())).toBe(true);
    expect(rfeEnded({ i485ApprovalDate: "2026-07-01" }, asked())).toBe(false);
    expect(rfeEnded({ caseBasis: "family", i130ApprovalDate: "2026-07-01" }, asked())).toBe(true);
    expect(rfeEnded({ caseBasis: "family", i485ApprovalDate: "2026-07-01" }, asked())).toBe(false);
  });

  it("reads the later of two decisions, so a denial before it and an approval after it end it", () => {
    expect(rfeEnded({ i140DenialDate: "2026-05-01", i140ApprovalDate: "2026-08-01" }, asked("I-140"))).toBe(true);
  });

  it("ends with the card only an approval gives", () => {
    expect(rfeEnded({ eadReceivedDate: "2026-07-01" }, asked("I-765"))).toBe(true);
    expect(rfeEnded({ eadReceivedDate: "2026-05-01" }, asked("I-765"))).toBe(false);
  });

  it("with no day it came, or a decision that isn't a day, stays as it was", () => {
    expect(rfeEnded({ i140ApprovalDate: "2026-07-01" }, asked("I-140", { receivedDate: "" }))).toBe(false);
    expect(rfeEnded({ i140ApprovalDate: "soon" }, asked("I-140"))).toBe(false);
  });

  it("keeps an answered one in the list, and the same list when nothing ended", () => {
    const answered = asked("I-140", { responseSubmittedDate: "2026-06-20" });
    expect(requestsLeft({ i140ApprovalDate: "2026-07-01" }, [answered])).toEqual([answered]);
    const entries = [asked("I-140")];
    expect(requestsLeft({}, entries)).toBe(entries);
  });
});

describe("a notice of intent to revoke", () => {
  const revoke = asked("I-140", { notice: "revoke" });
  it("isn't ended by an approval or a denial, whichever day", () => {
    expect(rfeEnded({ i140ApprovalDate: "2026-05-01" }, revoke)).toBe(false);
    expect(rfeEnded({ i140ApprovalDate: "2026-07-01" }, revoke)).toBe(false);
    expect(rfeEnded({ i140DenialDate: "2026-07-01" }, revoke)).toBe(false);
  });
  it("ends once the approval is revoked, on the day it came or later", () => {
    const c = { i140ApprovalDate: "2026-05-01" };
    expect(rfeEnded({ ...c, petitionRevokedDate: "2026-08-01" }, revoke)).toBe(true);
    expect(rfeEnded({ ...c, petitionRevokedDate: CAME }, revoke)).toBe(true);
    expect(rfeEnded({ ...c, petitionRevokedDate: "2026-06-09" }, revoke)).toBe(false);
  });
});

describe("DOL's request for information", () => {
  it.each(["eta9089CertificationDate", "eta9089DenialDate"])("ends with %s", (field) => {
    expect(rfiEnded({}, asked())).toBe(false);
    expect(rfiEnded({ [field]: CAME }, asked())).toBe(true);
    expect(rfiEnded({ [field]: "2026-06-09" }, asked())).toBe(false);
    expect(dolRequestsLeft({ [field]: "2026-07-01" }, [asked()])).toEqual([]);
  });
});
