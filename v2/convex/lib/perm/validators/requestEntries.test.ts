import { describe, expect, it } from "vitest";

import { requestEntryProblems } from "./requestEntries";

const open = (form?: string) => ({ receivedDate: "2026-11-02", ...(form ? { form } : {}) });
const answered = (form?: string) => ({ ...open(form), responseSubmittedDate: "2026-11-20" });

describe("one open request at a time", () => {
  it("takes a second RFI only once the first is answered", () => {
    expect(requestEntryProblems({ rfiEntries: [open(), open()] }).map((p) => p.ruleId)).toEqual(["V-RFI-06"]);
    expect(requestEntryProblems({ rfiEntries: [answered(), open()] })).toEqual([]);
  });

  it("judges each form's RFEs apart, one naming no form as the I-140's", () => {
    expect(requestEntryProblems({ rfeEntries: [open(), open("I-140")] }).map((p) => p.ruleId)).toEqual(["V-RFE-07"]);
    expect(requestEntryProblems({ rfeEntries: [open("I-140"), open("I-485"), open("I-765")] })).toEqual([]);
  });

  it("says nothing of an entry with no received day, or of no entries", () => {
    expect(requestEntryProblems({ rfiEntries: [open(), {}], rfeEntries: null })).toEqual([]);
    expect(requestEntryProblems({})).toEqual([]);
  });
});
