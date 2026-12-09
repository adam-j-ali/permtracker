import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import { TimelineLegendCompact } from "../TimelineLegend";
import { CALENDAR_STAGE_COLORS, WORK_VISA_STAGE_NAME } from "@/lib/calendar/types";

/**
 * The compact legend names the four PERM stages, and a page that draws more (the calendar's H-1B and H-2 dates, in
 * the ink) adds its own after them.
 */
describe("the compact legend", () => {
  it("names the four stages, and nothing about H-1B or H-2 on the timeline", () => {
    render(<TimelineLegendCompact />);
    for (const name of ["PWD", "Recruitment", "ETA 9089"]) expect(screen.getByText(name)).toBeInTheDocument();
    expect(screen.getByText("I-140")).toBeInTheDocument();
    expect(screen.queryByText("H-1B")).not.toBeInTheDocument();
  });

  it("adds the calendar's H-1B and H-2 stage after them, in the ink, its names kept whole", () => {
    const { container } = render(
      <TimelineLegendCompact extraStages={[{ name: WORK_VISA_STAGE_NAME, primary: CALENDAR_STAGE_COLORS.workVisa }]} />,
    );
    const h1b = screen.getByText("H-1B");
    expect(h1b.className).toMatch(/whitespace-nowrap/);
    const item = h1b.closest("div");
    expect(item?.textContent).toBe("H-1B and H-2");
    const swatch = item?.querySelector("[aria-hidden='true']") as HTMLElement;
    expect(swatch.style.backgroundColor).toBe("var(--foreground)");
    // After the four stages
    const names = [...container.querySelectorAll("span.font-semibold")].map((s) => s.textContent);
    expect(names.indexOf("H-1B and H-2")).toBeGreaterThan(names.indexOf("I-140"));
  });
});
