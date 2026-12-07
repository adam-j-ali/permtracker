// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import { FormField } from "@/components/forms/FormField";
import { TimelineHeader } from "@/components/timeline/TimelineHeader";

/**
 * WCAG findings axe made on the signed-in case pages (Dec 7 2026), held here:
 * - the form field put aria-required, aria-invalid and the error's link on a plain wrapper <div>, so the case and
 *   progress status selects never got them (aria-allowed-attr);
 * - the case page's timeline header was a row with no grid around it (aria-required-parent);
 * - the current month's label was dark green on the lime highlight, 2.54:1 (color-contrast).
 * The bell's name is held in notifications/__tests__/NotificationBell.name.test.tsx.
 */
describe("the form field's accessibility attributes", () => {
  it("reach a field, never a plain wrapper div", () => {
    const { container } = render(
      <FormField label="Case status" name="caseStatus" required error="Pick a status">
        <div className="relative">
          <select id="caseStatus" name="caseStatus" aria-required aria-describedby="caseStatus-error" aria-invalid>
            <option value="pwd">PWD</option>
          </select>
        </div>
      </FormField>,
    );
    const wrapper = container.querySelector("div.relative")!;
    expect(wrapper.getAttribute("aria-required")).toBeNull();
    expect(wrapper.getAttribute("aria-describedby")).toBeNull();
    expect(wrapper.getAttribute("aria-invalid")).toBeNull();
    expect(screen.getByRole("combobox").getAttribute("aria-required")).toBe("true");
  });

  it("still reach a field passed directly", () => {
    render(
      <FormField label="Employer name" name="employerName" required error="Needed">
        <input id="employerName" />
      </FormField>,
    );
    const input = screen.getByRole("textbox");
    expect(input.getAttribute("aria-required")).toBe("true");
    expect(input.getAttribute("aria-describedby")).toContain("employerName-error");
  });
});

describe("the timeline header", () => {
  const months = [new Date(2026, 10, 1), new Date(2026, 11, 1), new Date(2027, 0, 1)];
  const today = new Date(2026, 11, 7);

  it("is a row of column headers inside the timeline page's grid", () => {
    render(<TimelineHeader months={months} today={today} />);
    expect(screen.getAllByRole("columnheader")).toHaveLength(3);
  });

  it("carries no grid roles where no grid surrounds it (the case page)", () => {
    const { container } = render(<TimelineHeader months={months} today={today} grid={false} />);
    expect(container.querySelector('[role="row"]')).toBeNull();
    expect(container.querySelector('[role="columnheader"]')).toBeNull();
    expect(container.textContent).toContain("Dec");
  });

  it("writes the current month in black on its lime highlight, never green on green", () => {
    const { container } = render(<TimelineHeader months={months} today={today} />);
    const dec = [...container.querySelectorAll("span")].find((s) => s.textContent === "Dec")!;
    expect(dec.className).not.toMatch(/\btext-primary\b/);
    expect(dec.className).toMatch(/\btext-black\b/);
  });
});
