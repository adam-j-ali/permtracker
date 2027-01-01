import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const caution = vi.hoisted(() => ({ open: true }));
vi.mock("convex/react", () => ({ useQuery: () => caution.open }));

import { ClientTravelBanNote, TravelBanNote } from "../TravelBanNote";
import { TRAVEL_BAN, TRAVEL_BAN_COUNTRIES } from "@/lib/travelBan";

/**
 * The travel proclamation's caution on a case finishing abroad: shown when the country of birth on the case is one
 * Proclamation 10998 lists, with the proclamation linked, and never for a country it doesn't list, an adjustment in the
 * US or a case whose path isn't known. A wrong caution scares someone it doesn't touch; a missing one leaves out
 * someone it does.
 */

const note = () => screen.queryByRole("note", { name: "Travel restrictions" });

describe("the travel proclamation's caution", () => {
  it("shows on a consular case born in a listed country, names the proclamation and links its text", () => {
    render(<TravelBanNote caseData={{ greenCardPath: "consular", countryOfBirth: "IR" }} />);
    expect(note()).toHaveTextContent(
      "This may apply to you: Iran is listed in Proclamation 10998, which restricts immigrant visas for Iranian nationals.",
    );
    const link = screen.getByRole("link", { name: /Proclamation 10998 on the Federal Register/ });
    expect(link).toHaveAttribute("href", TRAVEL_BAN.url);
    expect(link).toHaveAttribute("target", "_blank");
  });

  it("reads the country of citizenship before the country of birth, and says which it read", () => {
    const { unmount } = render(<TravelBanNote caseData={{ greenCardPath: "consular", countryOfBirth: "IN", citizenshipCountry: "IR" }} />);
    expect(note()).toHaveTextContent("Iran is listed in Proclamation 10998");
    expect(note()).toHaveTextContent("We read this from the country of citizenship entered for this case.");
    unmount();
    // A citizenship the proclamation doesn't list stands, even beside a listed country of birth.
    const quiet = render(<TravelBanNote caseData={{ greenCardPath: "consular", countryOfBirth: "IR", citizenshipCountry: "CA" }} />);
    expect(quiet.container).toBeEmptyDOMElement();
    quiet.unmount();
    render(<TravelBanNote caseData={{ greenCardPath: "consular", countryOfBirth: "IR", citizenshipCountry: "" }} />);
    expect(note()).toHaveTextContent("We read this from the country of birth entered for this case.");
  });

  it("shows for a partial-list country too, whose immigrant visas are suspended all the same", () => {
    for (const [code, name] of [["NG", "Nigeria"], ["TM", "Turkmenistan"], ["VE", "Venezuela"]] as const) {
      const { unmount } = render(<TravelBanNote caseData={{ greenCardPath: "consular", countryOfBirth: code }} />);
      expect(note(), code).toHaveTextContent(`${name} is listed in Proclamation 10998`);
      unmount();
    }
  });

  it("finds a case abroad by its consulate dates when no path is picked, and speaks of a spouse's case as theirs", () => {
    render(<TravelBanNote caseData={{ nvcReceivedDate: "2025-03-01", countryOfBirth: "SY", householdRole: "spouse" }} />);
    expect(note()).toHaveTextContent("This may apply to your spouse: Syria is listed");
  });

  it("stays away from a country the proclamation doesn't list, an adjustment and an undecided path", () => {
    for (const caseData of [
      { greenCardPath: "consular", countryOfBirth: "IN" },
      // The Democratic Republic of the Congo isn't listed; the Republic of the Congo (CG) is.
      { greenCardPath: "consular", countryOfBirth: "CD" },
      { greenCardPath: "consular" },
      { greenCardPath: "adjustment", countryOfBirth: "IR" },
      { countryOfBirth: "IR" },
    ]) {
      const { container, unmount } = render(<TravelBanNote caseData={caseData} />);
      expect(container, JSON.stringify(caseData)).toBeEmptyDOMElement();
      unmount();
    }
  });

  it("says a birth in the Palestinian territories may apply through the Palestinian Authority's documents", () => {
    render(<TravelBanNote caseData={{ greenCardPath: "consular", countryOfBirth: "PS" }} />);
    expect(note()).toHaveTextContent("documents the Palestinian Authority issued or endorsed");
  });

  it("holds the proclamation's 39 countries: 19 in full and 20 in part, each once", () => {
    expect(TRAVEL_BAN_COUNTRIES).toHaveLength(39);
    expect(TRAVEL_BAN_COUNTRIES.filter((c) => c.scope === "full")).toHaveLength(19);
    expect(TRAVEL_BAN_COUNTRIES.filter((c) => c.scope === "partial")).toHaveLength(20);
    expect(new Set(TRAVEL_BAN_COUNTRIES.map((c) => c.code)).size).toBe(39);
  });
});

describe("the caution on a case manager's screen", () => {
  beforeEach(() => {
    caution.open = true;
  });

  it("speaks of the person the case is for, never the case manager", () => {
    render(<ClientTravelBanNote caseData={{ greenCardPath: "consular", countryOfBirth: "IR" }} />);
    expect(note()).toHaveTextContent("This may apply to the person this case is for: Iran is listed in Proclamation 10998");
  });

  it("stays quiet while the switch is off, and on a case that keeps a country of citizenship", () => {
    const { unmount } = render(<ClientTravelBanNote caseData={{ greenCardPath: "consular", countryOfBirth: "IR", citizenshipCountry: "CA" }} />);
    expect(note()).toBeNull();
    unmount();
    caution.open = false;
    render(<ClientTravelBanNote caseData={{ greenCardPath: "consular", countryOfBirth: "IR" }} />);
    expect(note()).toBeNull();
  });
});
