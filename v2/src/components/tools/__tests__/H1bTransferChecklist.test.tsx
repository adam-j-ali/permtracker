import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { H1B_TRANSFER_STEPS } from "@/lib/h1bTransfer";
import { H1bTransferChecklist } from "../H1bTransferChecklist";

describe("H1bTransferChecklist", () => {
  beforeEach(() => window.localStorage.clear());

  it("names a government source for every step", () => {
    for (const s of H1B_TRANSFER_STEPS) {
      expect(s.sources.length, s.id).toBeGreaterThan(0);
      for (const src of s.sources) expect(src.href, s.id).toMatch(/^https:\/\/www\.(uscis|ecfr|govinfo)\.gov\//);
    }
  });

  it("keeps a tick when the reader comes back, and lets it be undone", () => {
    const first = render(<H1bTransferChecklist />);
    fireEvent.click(screen.getByRole("checkbox", { name: /Check the day your stay ends/ }));
    first.unmount();
    render(<H1bTransferChecklist />);
    const box = screen.getByRole("checkbox", { name: /Check the day your stay ends/ });
    expect(box).toBeChecked();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuetext", `1 of ${H1B_TRANSFER_STEPS.length} done`);
    fireEvent.click(box);
    expect(box).not.toBeChecked();
  });
});
