import { describe, expect, it } from "vitest";

import { CASE_RECEIPT_FIELDS, formOfReceiptField, receiptsOfCase } from "./caseReceipts";

describe("receiptsOfCase", () => {
  it("lists each receipt field in the order a case moves, with its form", () => {
    expect(
      receiptsOfCase({
        apReceiptNumber: "IOE0912345678",
        i485ReceiptNumber: "IOE0912345676",
        i140ReceiptNumber: "LIN5590000001",
        eadReceiptNumber: "IOE0912345677",
      }),
    ).toEqual([
      { field: "i140ReceiptNumber", form: "I-140", receipt: "LIN5590000001" },
      { field: "i485ReceiptNumber", form: "I-485", receipt: "IOE0912345676" },
      { field: "eadReceiptNumber", form: "I-765", receipt: "IOE0912345677" },
      { field: "apReceiptNumber", form: "I-131", receipt: "IOE0912345678" },
    ]);
  });

  it("reads a receipt typed with spaces, dashes or lower case as the alert does", () => {
    expect(receiptsOfCase({ i485ReceiptNumber: " eac-35 1234 5678 " })).toEqual([
      { field: "i485ReceiptNumber", form: "I-485", receipt: "EAC3512345678" },
    ]);
  });

  it("leaves out what can't be watched: empty, too short, masked or not a receipt", () => {
    expect(
      receiptsOfCase({
        i140ReceiptNumber: "",
        i485ReceiptNumber: "IOE*123456789",
        eadReceiptNumber: "EAC35",
        apReceiptNumber: null,
      }),
    ).toEqual([]);
  });

  it("lists a number typed in two fields once, under the first", () => {
    expect(receiptsOfCase({ i485ReceiptNumber: "IOE0912345676", eadReceiptNumber: "ioe0912345676" })).toEqual([
      { field: "i485ReceiptNumber", form: "I-485", receipt: "IOE0912345676" },
    ]);
  });

  it("names each field's form, and nothing for a field that isn't a receipt", () => {
    for (const { field, form } of CASE_RECEIPT_FIELDS) expect(formOfReceiptField(field)).toBe(form);
    expect(formOfReceiptField("i485FilingDate")).toBeNull();
  });
});
