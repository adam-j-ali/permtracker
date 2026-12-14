import { describe, expect, it } from "vitest";

import { maskTypedDate, parsePastedDate } from "../pastedDate";

describe("parsePastedDate", () => {
  it.each([
    ["03/15/2025", "2025-03-15"],
    ["3/5/2025", "2025-03-05"],
    ["12/31/1999", "1999-12-31"],
    ["2025-03-15", "2025-03-15"],
    ["2025-3-5", "2025-03-05"],
    ["March 15, 2025", "2025-03-15"],
    ["march 15 2025", "2025-03-15"],
    ["Mar 15 2025", "2025-03-15"],
    ["Mar. 15, 2025", "2025-03-15"],
    ["Sept 15, 2025", "2025-09-15"],
    ["15 March 2025", "2025-03-15"],
    ["15 Mar 2025", "2025-03-15"],
    ["1st March 2025", "2025-03-01"],
    ["March 1st, 2025", "2025-03-01"],
  ])("reads %s as %s", (text, iso) => {
    // Arrange, Act
    const got = parsePastedDate(text);
    // Assert
    expect(got).toBe(iso);
  });

  it("ignores space and a trailing period around the date", () => {
    // Arrange, Act, Assert
    expect(parsePastedDate("  03/15/2025\n")).toBe("2025-03-15");
    expect(parsePastedDate("March 15, 2025.")).toBe("2025-03-15");
  });

  it.each([
    "",
    "next Tuesday",
    "02/30/2025",
    "13/01/2025",
    "2025-02-29",
    "Smarch 15, 2025",
    "03/15/25",
    "03/15/1850",
    "15 March",
    "2025",
    "March 15, 2025 and April 2, 2025",
  ])("refuses %j", (text) => {
    // Arrange, Act, Assert
    expect(parsePastedDate(text)).toBeNull();
  });

  it("knows a leap day", () => {
    // Arrange, Act, Assert
    expect(parsePastedDate("02/29/2024")).toBe("2024-02-29");
  });
});

describe("maskTypedDate: a birth date typed as digits", () => {
  it("adds the slashes as the digits arrive and keeps at most eight", () => {
    expect(maskTypedDate("0")).toBe("0");
    expect(maskTypedDate("03")).toBe("03/");
    expect(maskTypedDate("0315")).toBe("03/15/");
    expect(maskTypedDate("03152012")).toBe("03/15/2012");
    expect(maskTypedDate("031520129")).toBe("03/15/2012");
  });

  it("keeps the slashes a person types or pastes, month first", () => {
    expect(maskTypedDate("3/15/2012")).toBe("3/15/2012");
    expect(parsePastedDate(maskTypedDate("3/15/2012"))).toBe("2012-03-15");
    expect(maskTypedDate("3/")).toBe("3/");
    expect(maskTypedDate("03/15/2012")).toBe("03/15/2012");
    expect(parsePastedDate(maskTypedDate("03152012"))).toBe("2012-03-15");
    expect(maskTypedDate("12/31/20199")).toBe("12/31/2019");
  });

  it("lets a deleted slash go, so backspace never sticks", () => {
    expect(maskTypedDate("03/", { deleting: true })).toBe("03");
    expect(maskTypedDate("03/15/", { deleting: true })).toBe("03/15");
  });
});
