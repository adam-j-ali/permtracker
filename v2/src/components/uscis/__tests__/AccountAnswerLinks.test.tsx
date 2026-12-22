import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AccountAnswerLinks } from "../AccountAnswerLinks";

describe("the ways to a person's own answers at USCIS", () => {
  it("open only at USCIS, in a new tab with no referrer, once the receipt is whole, and no address on the page holds it", () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const { container } = render(<AccountAnswerLinks />);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    const box = screen.getByLabelText("Your receipt number");
    fireEvent.change(box, { target: { value: "IOE00000" } });
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(container.textContent).toContain("three letters and ten digits");
    fireEvent.change(box, { target: { value: " ioe 0000000001" } });
    fireEvent.change(screen.getByLabelText("Its form"), { target: { value: "I-765" } });
    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(4);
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
    expect(container.firstElementChild?.className).toContain("ph-no-capture");
    open.mockRestore();
  });
});
