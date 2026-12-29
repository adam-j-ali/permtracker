import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AccountAnswerLinks } from "../AccountAnswerLinks";

describe("the ways to a person's own answers at USCIS", () => {
  it("open only at USCIS, in a new tab with no referrer, once the receipt is whole, and no address on the page holds it", () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const { container } = render(<AccountAnswerLinks />);
    const box = screen.getByLabelText("Your receipt number");
    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(4);
    expect(buttons[0]!.textContent).toContain("Open my case at USCIS");
    // Without a whole number every button says what's missing and opens nothing.
    fireEvent.change(box, { target: { value: "IOE00000" } });
    fireEvent.click(buttons[0]!);
    expect(screen.getByRole("status").textContent).toContain("three letters and ten digits");
    expect(open).not.toHaveBeenCalled();
    fireEvent.change(box, { target: { value: " ioe 0000000001" } });
    fireEvent.change(screen.getByLabelText("Time left needs its form"), { target: { value: "I-765" } });
    // A link's address is what analytics tools record when a person leaves: none here, and none holding the receipt.
    expect(container.querySelectorAll("a")).toHaveLength(0);
    expect(container.innerHTML.replace(/value="[^"]*"/g, "")).not.toContain("0000000001");
    buttons.forEach((b) => fireEvent.click(b));
    expect(open).toHaveBeenCalledTimes(4);
    for (const [url, target, how] of open.mock.calls) {
      expect(url).toMatch(/^https:\/\/my\.uscis\.gov\/.*IOE0000000001/);
      expect([target, how]).toEqual(["_blank", "noopener,noreferrer"]);
    }
    expect(open.mock.calls[2]![0]).toContain("/cases/I-765/processing_times/");
    expect(open.mock.calls[0]![0]).toMatch(/\/cases\/IOE0000000001$/);
    expect(container.firstElementChild?.className).toContain("ph-no-capture");
    open.mockRestore();
  });
});
