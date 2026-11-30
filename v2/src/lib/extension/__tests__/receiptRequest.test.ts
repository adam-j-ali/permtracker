import { describe, expect, it } from "vitest";

import { parseReceiptRequest, RECEIPT_BODY_MAX } from "../receiptRequest";

describe("parseReceiptRequest", () => {
  it("reads one receipt in any spelling a person types, as the receipt page does", () => {
    for (const typed of ["IOE0000000012", "ioe0000000012", "IOE 0000 0000 12", "IOE-0000000012", " EAC3512345678 "]) {
      const r = parseReceiptRequest(JSON.stringify({ receipt: typed }));
      expect(r.ok, typed).toBe(true);
    }
    expect(parseReceiptRequest('{"receipt":"ioe-0000000012"}')).toEqual({ ok: true, receipt: "IOE0000000012" });
  });

  it("refuses an oversized body before parsing it", () => {
    expect(parseReceiptRequest(JSON.stringify({ receipt: "IOE0000000012", pad: "x".repeat(RECEIPT_BODY_MAX) })).ok).toBe(false);
  });

  it("refuses everything else", () => {
    for (const text of ["", "[]", "null", "IOE0000000012", '{"receipt":12}', '{"receipt":"IOE000000001"}', '{"receipt":"G-100-26001-123456"}', '{"number":"IOE0000000012"}']) {
      expect(parseReceiptRequest(text).ok, text).toBe(false);
    }
  });
});
