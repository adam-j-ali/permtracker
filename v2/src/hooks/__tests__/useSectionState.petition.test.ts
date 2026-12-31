/**
 * The form's sections for a case whose category needs no labor certification: the I-140 is its first section, open
 * from the start, with no certification asked for first.
 */
import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { CaseFormData } from "../../lib/forms";
import { useSectionState } from "../useSectionState";

const base = (overrides: Partial<CaseFormData> = {}): Partial<CaseFormData> => ({
  caseStatus: "i140",
  progressStatus: "working",
  isProfessionalOccupation: false,
  additionalRecruitmentMethods: [],
  ...overrides,
});

describe("useSectionState: a case with no PERM", () => {
  it("opens at the I-140, enabled with no certification", () => {
    const { result } = renderHook(() => useSectionState(base({ ebCategory: "EB-2-NIW" })));
    const { i140, pwd } = result.current.sectionStates;
    expect(i140).toMatchObject({ isOpen: true, isEnabled: true });
    expect(i140.disabledReason).toBeUndefined();
    expect(pwd.isOpen).toBe(false);
  });

  it("opens the section of a filing held only by its number", () => {
    const states = (c: Partial<CaseFormData>) => renderHook(() => useSectionState(base({ ebCategory: "EB-3-skilled", ...c }))).result.current.sectionStates;
    expect(states({}).eta9089.isEnabled).toBe(false);
    expect(states({ eta9089CaseNumber: "G-100-26142-123456" }).eta9089.isEnabled).toBe(true);
    const petition = states({ i140ReceiptNumber: "IOE0000000011" });
    expect([petition.i140.isEnabled, petition.greenCard.isEnabled]).toEqual([true, true]);
  });

  it("keeps a case that needs a labor certification behind its certification, as before", () => {
    const { result } = renderHook(() => useSectionState(base({ ebCategory: "EB-3-skilled", caseStatus: "pwd" })));
    expect(result.current.sectionStates.i140.isEnabled).toBe(false);
    expect(result.current.sectionStates.pwd.isOpen).toBe(true);
  });
});

describe("useSectionState: where a saved case opens", () => {
  const opened = (c: Partial<CaseFormData>, saved: Record<string, unknown> | undefined = {}) => {
    const { sectionStates } = renderHook(() => useSectionState(base(c), saved)).result.current;
    return Object.entries(sectionStates).filter(([, s]) => s.isOpen).map(([name]) => name);
  };

  it("opens the section it has reached, and only that one", () => {
    expect(opened({ ebCategory: "EB-3-skilled" })).toEqual(["pwd"]);
    expect(opened({ ebCategory: "EB-3-skilled", pwdFilingDate: "2026-01-05" })).toEqual(["pwd"]);
    expect(opened({ ebCategory: "EB-3-skilled", eta9089FilingDate: "2026-01-05" })).toEqual(["eta9089"]);
    expect(opened({ ebCategory: "EB-3-skilled", i140FilingDate: "2026-06-05" })).toEqual(["i140"]);
  });

  it("opens the next section once the one it has reached is complete", () => {
    expect(opened({ ebCategory: "EB-3-skilled", eta9089FilingDate: "2025-01-05", eta9089CertificationDate: "2026-01-05" })).toEqual(["i140"]);
    expect(opened({ ebCategory: "EB-2-NIW", i140FilingDate: "2025-01-05", i140ApprovalDate: "2026-01-05" })).toEqual(["greenCard"]);
  });

  it("still opens the next section for a date typed into it", () => {
    const { result, rerender } = renderHook((c: Partial<CaseFormData>) => useSectionState(base({ ebCategory: "EB-3-skilled", pwdFilingDate: "2026-01-05", ...c }), {}), { initialProps: {} });
    expect(result.current.sectionStates.recruitment.isOpen).toBe(false);
    rerender({ pwdDeterminationDate: "2026-06-05" });
    expect(result.current.sectionStates.recruitment.isOpen).toBe(true);
  });

  it("opens a new case at its road's first section, whatever was typed ahead", () => {
    expect(renderHook(() => useSectionState(base({ ebCategory: "EB-3-skilled", i140FilingDate: "2026-06-05" }))).result.current.sectionStates.pwd.isOpen).toBe(true);
  });
});
