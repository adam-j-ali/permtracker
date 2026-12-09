import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";

import { WaitingWelcomeStep } from "../WaitingWelcomeStep";

describe("setup's first screen for someone waiting on their green card", () => {
  it("shows the road in order and goes on to adding the case", () => {
    const onNext = vi.fn();
    render(<WaitingWelcomeStep onNext={onNext} />);
    const road = screen.getByRole("list", { name: "The road to your green card" });
    const stops = within(road).getAllByRole("listitem").map((li) => (li.textContent ?? "").trim());
    expect(stops).toHaveLength(5);
    expect(stops[0]).toMatch(/^PERM/);
    expect(stops[4]).toMatch(/^Your green card/);
    fireEvent.click(screen.getByRole("button", { name: "Add your case" }));
    expect(onNext).toHaveBeenCalledOnce();
  });
});
