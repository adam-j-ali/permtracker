import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { AccountAnswerLinks } from "../AccountAnswerLinks";

describe("the links to a person's own answers at USCIS", () => {
  it("open only at USCIS, in a new tab, with no referrer, once the receipt is whole", () => {
    const { container } = render(<AccountAnswerLinks />);
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    const box = screen.getByLabelText("Your receipt number");
    fireEvent.change(box, { target: { value: "IOE00000" } });
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(container.textContent).toContain("three letters and ten digits");
    fireEvent.change(box, { target: { value: " ioe 0000000001" } });
    fireEvent.change(screen.getByLabelText("Its form"), { target: { value: "I-765" } });
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(4);
    for (const l of links) {
      expect(l.getAttribute("href")).toMatch(/^https:\/\/my\.uscis\.gov\/.*IOE0000000001/);
      expect(l.getAttribute("rel")).toBe("noopener noreferrer");
      expect(l.getAttribute("target")).toBe("_blank");
    }
    expect(links[2]!.getAttribute("href")).toContain("/cases/I-765/processing_times/");
    expect(container.firstElementChild?.className).toContain("ph-no-capture");
  });
});
