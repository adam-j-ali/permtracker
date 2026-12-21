import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { StepInquiry } from "@/lib/caseInquiry";

import { StepInquiryLines } from "../StepInquiryLines";

/**
 * The line under a pending USCIS step: whether it can be asked about yet, the case inquiry tool opened on its form,
 * the congressional inquiry guide once a question is open, and the client's details marked on the case manager's side.
 */

const NOW: StepInquiry = {
  step: "i485",
  form: "I-485",
  kind: "answer",
  answer: { kind: "now", cutoff: "2025-03-05" },
  offices: [{ office: "FOD", label: "All Field Offices" }],
  published: "2026-12-09",
};
const LATER: StepInquiry = { ...NOW, step: "i140", form: "I-140", answer: { kind: "later", cutoff: "2026-05-23", from: "2027-03-07", days: 84 } };

const textOf = (el: HTMLElement) => el.textContent?.replace(/\s+/g, " ").trim();

describe("StepInquiryLines", () => {
  it("draws nothing with nothing to say", () => {
    const { container } = render(<StepInquiryLines inquiries={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("says a case can be asked about now, links the tool on its form and the congressional inquiry guide", () => {
    // Act
    render(<StepInquiryLines inquiries={[NOW]} />);
    // Assert
    const line = screen.getByTestId("inquiry-i485");
    expect(textOf(line)).toContain(
      "You can ask USCIS about your I-485 now: it's past the time USCIS takes to finish 93% of similar cases (all field offices, posted December 9, 2026).",
    );
    expect(screen.getByRole("link", { name: "When and how to ask USCIS" })).toHaveAttribute("href", "/tools/uscis-case-inquiry?form=I-485");
    expect(screen.getByRole("link", { name: "How a congressional inquiry works" })).toHaveAttribute("href", "/guides/uscis-congressional-inquiry");
    expect(line.className).toContain("border-l-data-good");
  });

  it("dates a later one, in yellow, with no congressional link before a question is open", () => {
    render(<StepInquiryLines inquiries={[LATER]} />);
    const line = screen.getByTestId("inquiry-i140");
    expect(textOf(line)).toContain("Your I-140 is under normal processing times. If you do not receive any correspondence by March 7, 2027,");
    expect(line.className).toContain("border-l-data-warn");
    expect(screen.queryByRole("link", { name: "How a congressional inquiry works" })).not.toBeInTheDocument();
  });

  it("says the cutoff couldn't be read when it couldn't", () => {
    render(<StepInquiryLines inquiries={[{ step: "ead", form: "I-765", kind: "unreadable" }]} />);
    expect(textOf(screen.getByTestId("inquiry-ead"))).toContain("USCIS's cutoff for asking about your work permit (I-765) couldn't be read just now.");
  });

  it("marks the client's office and dates on the case manager's side, and only there", () => {
    const { container, unmount } = render(<StepInquiryLines inquiries={[LATER]} whose="this" markPrivate />);
    expect(textOf(screen.getByTestId("inquiry-i140"))).toContain("This I-140 is under normal processing times. If you do not receive any correspondence by March 7, 2027,");
    const marked = Array.from(container.querySelectorAll("[data-private]")).map((el) => el.textContent);
    expect(marked).toEqual(["March 7, 2027", "all field offices"]);
    unmount();
    const own = render(<StepInquiryLines inquiries={[LATER]} />);
    expect(own.container.querySelector("[data-private]")).toBeNull();
  });
});
