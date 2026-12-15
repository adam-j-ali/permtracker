import { describe, expect, it } from "vitest";

import { updateLines } from "@convex/lib/uscisAccountUpdates";
import { NOT_LISTED, NO_CODE, SILENT_ONLY, accountCode } from "@/lib/uscis/accountCodes";
import { updatesForCase, withAccountUpdates, type SavedReceiptUpdates } from "../accountUpdates";

const I485 = "IOE0000000011";
const EAD = "IOE0000000012";
const SPOUSE_I485 = "IOE0000000013";

const line = (on: string, code: string | null = "FTA0") => ({ on, code, meaning: "m", silent: false });
const saved = (receipt: string, ...on: string[]): SavedReceiptUpdates => ({ receipt, lines: on.map((d) => line(d)) });

describe("which receipt and which case a saved update goes under", () => {
  it("puts each receipt's updates under the field that holds it, never under another receipt of the same case", () => {
    // Arrange
    const own = { _id: "own", i485ReceiptNumber: I485, eadReceiptNumber: EAD };
    // Act
    const by = updatesForCase(own, [saved(I485, "2026-11-02"), saved(EAD, "2026-10-01", "2026-09-01")]);
    // Assert
    expect(by.i485ReceiptNumber?.map((l) => l.on)).toEqual(["2026-11-02"]);
    expect(by.eadReceiptNumber?.map((l) => l.on)).toEqual(["2026-10-01", "2026-09-01"]);
    expect(by.apReceiptNumber).toBeUndefined();
  });

  it("keeps a spouse's receipt on the spouse's case, never on the person's own", () => {
    const reads = [saved(I485, "2026-11-02"), saved(SPOUSE_I485, "2026-12-01")];
    expect(updatesForCase({ _id: "own", i485ReceiptNumber: I485 }, reads)).toEqual({ i485ReceiptNumber: reads[0]!.lines });
    expect(updatesForCase({ _id: "sp", householdRole: "spouse", i485ReceiptNumber: SPOUSE_I485 }, reads)).toEqual({ i485ReceiptNumber: reads[1]!.lines });
  });

  it("shows nothing on a case that no longer holds the number, however it was saved", () => {
    // The receipt was corrected on the case since its updates were saved.
    expect(updatesForCase({ _id: "own", i485ReceiptNumber: SPOUSE_I485 }, [saved(I485, "2026-11-02")])).toEqual({});
  });

  it("never puts updates on the sample case, even one holding the number", () => {
    const sample = { _id: "s", isSample: true, i485ReceiptNumber: I485 };
    expect(updatesForCase(sample, [saved(I485, "2026-11-02")])).toEqual({});
    expect(withAccountUpdates(sample, [saved(I485, "2026-11-02")])).toBe(sample);
  });

  it("shows a number kept in two fields of one case once, under the first", () => {
    const by = updatesForCase({ _id: "own", i485ReceiptNumber: I485, eadReceiptNumber: I485 }, [saved(I485, "2026-11-02")]);
    expect(Object.keys(by)).toEqual(["i485ReceiptNumber"]);
  });

  it("reads a number however the case stored it", () => {
    expect(Object.keys(updatesForCase({ _id: "own", i485ReceiptNumber: ` ${I485.toLowerCase()} ` }, [saved(I485, "2026-11-02")]))).toEqual(["i485ReceiptNumber"]);
  });
});

describe("a saved receipt's updates as lines", () => {
  it("lists newest first, each code with its words from the one table, and a silent update as only a timestamp", () => {
    // Arrange: a coded update, one with no code, an unlisted code, and a timestamp that moved on its own (UTC evening
    // of Dec 8 is still Dec 8 in Washington)
    const lines = updateLines({
      updates: [
        { on: "2026-10-01", code: "FTA0" },
        { on: "2026-11-15" },
        { on: "2026-09-01", code: "ZZ9" },
      ],
      silentAt: ["2026-12-08T22:10:00Z"],
    });
    // Assert
    expect(lines).toEqual([
      { on: "2026-12-08", code: null, meaning: SILENT_ONLY, silent: true },
      { on: "2026-11-15", code: null, meaning: NO_CODE, silent: false },
      { on: "2026-10-01", code: "FTA0", meaning: accountCode("FTA0")!.short, silent: false },
      { on: "2026-09-01", code: "ZZ9", meaning: NOT_LISTED, silent: false },
    ]);
    expect(SILENT_ONLY).not.toMatch(/officer|touch/i);
  });
});
