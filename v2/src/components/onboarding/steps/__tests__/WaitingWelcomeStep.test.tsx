import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import { WaitingWelcomeStep } from "../WaitingWelcomeStep";

describe("setup's first screen for someone waiting on their green card", () => {
  it("shows the home they'll get, as real pictures, and goes on to adding the case", () => {
    const onNext = vi.fn();
    render(<WaitingWelcomeStep onNext={onNext} />);
    expect(screen.getByRole("img", { name: /Your green card home for a sample case/ })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /Its road/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add your case" }));
    expect(onNext).toHaveBeenCalledOnce();
  });
});
