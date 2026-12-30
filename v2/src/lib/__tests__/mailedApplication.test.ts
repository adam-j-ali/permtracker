import { describe, expect, it } from "vitest";

import { wasMailed } from "@/lib/mailedApplication";

describe("an application mailed in October 2025", () => {
  it("is a decided case with no day count, received after the mailing window", () => {
    expect(wasMailed({ days: null, receivedDate: "2026-05-04" })).toBe(true);
    expect(wasMailed({ days: 110, receivedDate: "2026-05-04" })).toBe(false);
    // An older file's row without a count is only a row without a count.
    expect(wasMailed({ days: null, receivedDate: "2012-05-04" })).toBe(false);
    expect(wasMailed({ days: null, receivedDate: null })).toBe(false);
  });
});
