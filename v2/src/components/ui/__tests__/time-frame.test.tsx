import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { TimeFrameBoxes } from "@/components/ui/time-frame";

afterEach(cleanup);

describe("TimeFrameBoxes over monthly figures", () => {
  const draw = (onChange: (v: unknown) => void, value: Parameters<typeof TimeFrameBoxes>[0]["value"]) =>
    render(<TimeFrameBoxes value={value} onChange={onChange} today="2026-09-30" earliest="2026-01-01" monthsOnly />);

  it("asks for two months, never two days, and keeps them whole and in order", () => {
    const onChange = vi.fn();
    draw(onChange, { kind: "range", from: "2026-02-01", to: "2026-04-30" });
    expect(document.querySelector('input[type="date"]')).toBeNull();
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-06" } });
    expect(onChange).toHaveBeenCalledWith({ kind: "range", from: "2026-06-01", to: "2026-06-30" });
  });

  it("offers the section's own standing figures first, and gives back nothing for them", () => {
    const onChange = vi.fn();
    render(
      <TimeFrameBoxes<Parameters<typeof TimeFrameBoxes>[0]["value"] | null>
        value={{ kind: "last", months: 3 }}
        onChange={onChange}
        today="2026-09-30"
        earliest="2026-01-01"
        usual="Last 7 and 30 days"
      />,
    );
    fireEvent.change(screen.getByLabelText("Time frame"), { target: { value: "usual" } });
    expect(onChange).toHaveBeenCalledWith(null);
  });
});
