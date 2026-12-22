import { describe, expect, it } from "vitest";

import { receiptOffer } from "../receiptOffer";

const DAY = "2026-03-04";

describe("receiptOffer: what a typed receipt may fill, once the person says so", () => {
  it("offers the received day for both empty dates and the center the letters name", () => {
    expect(receiptOffer("i140ReceiptNumber", "lin2612345678", { form: "I-140", receivedOn: DAY }, {})).toEqual({
      wrongForm: null,
      fill: [
        { field: "i140FilingDate", value: DAY },
        { field: "i140ReceiptDate", value: DAY },
        { field: "i140ServiceCenter", value: "Nebraska" },
      ],
    });
  });

  it("never offers over a typed value", () => {
    const got = receiptOffer("i140ReceiptNumber", "LIN3512345678", { form: "I-140", receivedOn: DAY }, { i140FilingDate: "2026-02-01", i140ServiceCenter: "Texas" });
    expect(got.fill).toEqual([{ field: "i140ReceiptDate", value: DAY }]);
  });

  it("says a receipt is another form's and offers no date from it", () => {
    expect(receiptOffer("i485ReceiptNumber", "IOE0000000012", { form: "I-765", receivedOn: DAY }, {})).toEqual({ wrongForm: "I-765", fill: [] });
  });

  it("takes an EB-4's or EB-5's petition in the petition's box, and no center for an online receipt", () => {
    expect(receiptOffer("i140ReceiptNumber", "IOE0000000012", { form: "I-360", receivedOn: DAY }, { i140ReceiptDate: DAY }).fill).toEqual([
      { field: "i140FilingDate", value: DAY },
    ]);
  });

  it("offers no date while the receipt's form isn't known", () => {
    expect(receiptOffer("i485ReceiptNumber", "IOE0000000012", { form: null, receivedOn: DAY }, {}).fill).toEqual([]);
  });
});
