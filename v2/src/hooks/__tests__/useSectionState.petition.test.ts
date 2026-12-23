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
    const petition = states({ i140ReceiptNumber: "IOE0123456789" });
    expect([petition.i140.isEnabled, petition.greenCard.isEnabled]).toEqual([true, true]);
  });

  it("keeps a case that needs a labor certification behind its certification, as before", () => {
    const { result } = renderHook(() => useSectionState(base({ ebCategory: "EB-3-skilled", caseStatus: "pwd" })));
    expect(result.current.sectionStates.i140.isEnabled).toBe(false);
    expect(result.current.sectionStates.pwd.isOpen).toBe(true);
  });
});
