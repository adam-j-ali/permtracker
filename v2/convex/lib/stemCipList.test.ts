import { describe, expect, it } from "vitest";

import { checkStemCip, readCipCode, STEM_LIST } from "./stemCipList";

/** Codes checked by hand against DHS's 2024 list PDF (Last Updated: July 22, 2024), read Dec 14 2026. */
describe("DHS STEM Designated Degree Program List", () => {
  it("is the dated list, with its four whole series", () => {
    expect(STEM_LIST.lastUpdated).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect([...STEM_LIST.wholeSeries]).toEqual(["14", "26", "27", "40"]);
    expect(STEM_LIST.size).toBeGreaterThan(400);
  });

  it("finds a listed code with its title, typed with or without the dot", () => {
    expect(checkStemCip("11.0701")).toEqual({ kind: "listed", code: "11.0701", title: "Computer Science.", wholeSeries: false });
    expect(checkStemCip(" 110701 ")).toMatchObject({ kind: "listed", code: "11.0701" });
    // A title that wraps onto two lines in the PDF reads whole.
    expect(checkStemCip("10.0304")).toMatchObject({ title: "Animation, Interactive Technology, Video Graphics, and Special Effects." });
  });

  it("counts any code in a whole series, printed or not", () => {
    expect(checkStemCip("14.0901")).toMatchObject({ kind: "listed", wholeSeries: true });
    expect(checkStemCip("27.9998")).toEqual({ kind: "listed", code: "27.9998", title: null, wholeSeries: true });
  });

  it("says a code outside the list isn't on it", () => {
    // Business Administration and Management, General: series 52 is listed only code by code.
    expect(checkStemCip("52.0201")).toEqual({ kind: "not-listed", code: "52.0201" });
  });

  it("waits while a code is being typed and refuses what isn't a six-digit code", () => {
    expect(readCipCode("")).toBe("incomplete");
    expect(readCipCode("11.07")).toBe("incomplete");
    expect(readCipCode("1107")).toBe("incomplete");
    expect(checkStemCip("11.07011")).toEqual({ kind: "invalid" });
    expect(checkStemCip("computer")).toEqual({ kind: "invalid" });
  });
});
