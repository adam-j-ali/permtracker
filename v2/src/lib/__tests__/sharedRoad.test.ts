/** The road on a shared case's page: its visa step says what the server read, and never asks for what the page can't hold. */
import { describe, expect, it } from "vitest";

import { caseRoadView } from "@/lib/caseRoadView";
import { sharedRoadView } from "@/lib/sharedRoad";

const c = { caseStatus: "i485", ebCategory: "EB-2", eta9089FilingDate: "2024-02-01", eta9089CertificationDate: "2025-06-01", i140FilingDate: "2025-08-01", i140ApprovalDate: "2025-10-01" };
const visa = (steps: { id: string; state: string; note?: string }[]) => steps.find((s) => s.id === "visa")!;

describe("the shared case's road", () => {
  it("never asks the reader for a country of birth the page doesn't show", () => {
    expect(visa(caseRoadView(c as never)).note).toMatch(/country of birth/);
    expect(visa(sharedRoadView(c, null)).note).toBeUndefined();
  });

  it("ticks the visa step only on a yes", () => {
    expect(visa(sharedRoadView(c, true)).state).toBe("done");
    expect(visa(sharedRoadView(c, false)).state).not.toBe("done");
    expect(visa(sharedRoadView(c, null)).state).not.toBe("done");
  });
});
