import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { FormHelpPanel } from "../FormHelpPopover";

const words = (road: React.ComponentProps<typeof FormHelpPanel>["road"]) => render(<FormHelpPanel road={road} />).container.textContent ?? "";

describe("the case form's help", () => {
  it("explains the PERM steps to a case that has them", () => {
    const t = words("perm");
    for (const s of ["PWD (Prevailing Wage)", "Recruitment", "ETA 9089", "4. I-140", "Key regulations"]) expect(t).toContain(s);
  });

  it("explains only the I-140 to a case that starts there", () => {
    const t = words("petition");
    expect(t).toContain("I-140 (Immigrant Petition)");
    expect(t).not.toMatch(/PWD|Recruitment|4\. I-140/);
  });

  it.each(["o1", "i751", "family", null] as const)("names no PERM step on another kind of case (%s)", (road) => {
    const t = words(road);
    expect(t).toContain("How this form works");
    expect(t).toContain("Warnings and errors");
    expect(t).not.toMatch(/PERM|PWD|Recruitment|ETA 9089|I-140/);
  });
});
