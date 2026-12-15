import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import { CaseTimelineShare } from "../CaseTimelineShare";
import type { CaseForTimeline } from "@/lib/caseTimelinePrefill";

/**
 * "Add your dates" on a case's own page, with the real share form: it shows only the boxes of the case's road. A case
 * finishing abroad is never asked an I-485 date (a person there has none, and a save would refuse one); a case in the US
 * never sees the consulate's; a family case is asked its I-130, never an I-140. The form opens filled from the case.
 */

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://example.convex.cloud");
  window.localStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true, mine: null }), { status: 200 })));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const ADJUSTMENT_ONLY = [
  "I-485 filed",
  "Biometrics appointment",
  "Work permit (EAD) approved",
  "Travel document (advance parole) approved",
  "USCIS office handling the I-485",
  "Service center that took in the I-485",
  "Case moved to a field office",
  "Green card arrived in the mail",
];
const ABROAD_ONLY = ["National Visa Center case created", "NVC fees paid", "DS-260 submitted", "Documentarily complete (DQ)"];

function openForm(caseData: CaseForTimeline): void {
  render(<CaseTimelineShare caseData={caseData} own />);
  fireEvent.click(screen.getByRole("button", { name: "Share my timeline" }));
}
const shown = (labels: readonly string[]) => labels.filter((l) => screen.queryByLabelText(l) !== null);
const value = (label: string) => (screen.getByLabelText(label) as HTMLInputElement | HTMLSelectElement).value;
const categories = () => Array.from((screen.getByLabelText("Category") as HTMLSelectElement).options).map((o) => o.value).filter(Boolean);

describe("the share form on a case's page follows the case's road", () => {
  it("asks a consular case its National Visa Center steps and interview, and nothing of an I-485", () => {
    openForm({
      ebCategory: "EB-2",
      countryOfBirth: "IN",
      greenCardPath: "consular",
      i140ApprovalDate: "2025-01-25",
      nvcReceivedDate: "2025-03-01",
      nvcFeesPaidDate: "2025-03-20",
      consularInterviewDate: "2025-09-10",
      // A stray date from the other path, which the case may still hold: never put in the form.
      eadApprovalDate: "2025-04-01",
    });
    expect(shown(ADJUSTMENT_ONLY)).toEqual([]);
    expect(shown(ABROAD_ONLY)).toEqual(ABROAD_ONLY);
    expect(value("National Visa Center case created")).toBe("2025-03-01");
    expect(value("Interview")).toBe("2025-09-10");
    expect(value("I-140 approved")).toBe("2025-01-25");
    // The case already says where it finishes: no question about it, and no box that belongs to the other path.
    expect(screen.queryByLabelText("After the I-140")).toBeNull();
    // Its fold names the petition only: the work permit and travel document are an adjustment's.
    const fold = screen.getByLabelText("I-140 approved").closest("details")!.querySelector("summary")!;
    expect(fold.textContent!.trim()).toBe("More, if you have it: the I-140");
  });

  it("asks an adjustment its I-485 dates and office, and nothing of the consulate", () => {
    openForm({
      ebCategory: "EB-3-professional",
      countryOfBirth: "PH",
      greenCardPath: "adjustment",
      i140ApprovalDate: "2025-01-25",
      i485FilingDate: "2025-08-01",
      i485BiometricsDate: "2025-09-02",
    });
    expect(shown(ABROAD_ONLY)).toEqual([]);
    expect(value("I-485 filed")).toBe("2025-08-01");
    expect(value("Biometrics appointment")).toBe("2025-09-02");
    expect(screen.getByLabelText("USCIS office handling the I-485")).toBeInTheDocument();
    expect(screen.queryByLabelText("After the I-140")).toBeNull();
    expect(value("Category")).toBe("eb3");
    expect(categories()).not.toContain("f2a");
  });

  it("asks a family case abroad its I-130 and offers only family categories, with no I-140, premium or PERM number", () => {
    openForm({
      caseBasis: "family",
      familyCategory: "F2A",
      countryOfBirth: "MX",
      greenCardPath: "consular",
      i130FilingDate: "2023-04-01",
      i130ApprovalDate: "2024-09-15",
      nvcReceivedDate: "2024-10-01",
    });
    expect(value("I-130 filed")).toBe("2023-04-01");
    expect(screen.queryByLabelText("I-140 filed")).toBeNull();
    expect(screen.queryByText("Did the I-140 have premium processing?")).toBeNull();
    expect(screen.queryByLabelText("PERM case number, if the case has one")).toBeNull();
    expect(shown(ADJUSTMENT_ONLY)).toEqual([]);
    expect(value("Category")).toBe("f2a");
    expect(categories()).toEqual(["family-ir", "f1", "f2a", "f2b", "f3", "f4"]);
  });

  it("still asks where the case finishes while the case hasn't said", () => {
    openForm({ ebCategory: "EB-2", i140ApprovalDate: "2025-01-25" });
    expect(screen.getByLabelText("After the I-140")).toBeInTheDocument();
    expect(value("I-140 approved")).toBe("2025-01-25");
  });

  it("says a spouse's or child's case is a dependent's", () => {
    openForm({ ebCategory: "EB-2", greenCardPath: "adjustment", i485FilingDate: "2025-08-01", householdRole: "spouse" });
    expect(value("Whose case this is")).toBe("dependent");
  });

  it("isn't offered on a road the green card timelines don't hold", () => {
    for (const caseData of [
      { caseBasis: "asylum", i485FilingDate: "2025-08-01" },
      { caseBasis: "tps", eadApprovalDate: "2025-08-01" },
      { caseBasis: "opt", eadApprovalDate: "2025-08-01" },
    ] as CaseForTimeline[]) {
      const { container, unmount } = render(<CaseTimelineShare caseData={caseData} own />);
      expect(container, String(caseData.caseBasis)).toBeEmptyDOMElement();
      unmount();
    }
  });
});
