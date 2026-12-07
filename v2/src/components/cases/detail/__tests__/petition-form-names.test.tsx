import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { CaseDetailData } from "../case-detail-types";
import { I140Tab } from "../I140Tab";

/** An EB-4's petition is the I-360 and an EB-5's the I-526: the case page names the form, never "I-140", for them. */
const petitionCase = (ebCategory: string, extra: Partial<CaseDetailData> = {}) =>
  ({ caseStatus: "i140", ebCategory, rfeEntries: [], ...extra }) as unknown as CaseDetailData;

describe("the petition's own form on the case page", () => {
  it("calls an EB-5 case's petition the I-526", () => {
    const { container } = render(<I140Tab caseData={petitionCase("EB-5")} />);
    expect(container.textContent).toContain("I-526");
    // Nothing on the tab speaks of an I-140, the comparison with people's I-140s included.
    expect(container.textContent).not.toContain("I-140");
  });

  it("calls an EB-4 case's petition the I-360, filed or not", () => {
    const { container } = render(<I140Tab caseData={petitionCase("EB-4", { i140FilingDate: "2026-02-01" } as Partial<CaseDetailData>)} />);
    expect(container.textContent).toContain("I-360 filed");
    expect(container.textContent).not.toContain("I-140");
  });

  it("keeps the I-140 for an NIW case", () => {
    const { container } = render(<I140Tab caseData={petitionCase("EB-2-NIW")} />);
    expect(container.textContent).toContain("I-140");
  });
});
