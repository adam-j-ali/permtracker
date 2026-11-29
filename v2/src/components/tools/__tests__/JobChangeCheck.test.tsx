import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import { JobChangeCheck } from "../JobChangeCheck";

/** The rules are pinned in convex/lib/perm/calculators/jobChange.test.ts; these pin what the reader sees and can reach. */
describe("JobChangeCheck", () => {
  it("says it isn't legal advice before any answer", () => {
    render(<JobChangeCheck />);
    expect(screen.getByText(/isn.t legal advice/)).toBeInTheDocument();
  });

  it("answers the five parts of the case for its starting answers, each with its rule linked to the source", () => {
    render(<JobChangeCheck />);
    expect(screen.getByRole("heading", { name: "What happens to your case" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Your priority date stays yours/ })).toBeInTheDocument();
    const rule = screen.getAllByRole("link", { name: /8 CFR 204\.5\(e\)\(1\) and \(2\)/ })[0]!;
    expect(rule).toHaveAttribute("href", expect.stringContaining("ecfr.gov"));
    expect(rule).toHaveAttribute("target", "_blank");
  });

  it("asks about the I-485 only once there's an I-140, and its clock only once it's pending", () => {
    render(<JobChangeCheck />);
    fireEvent.click(screen.getByLabelText("PERM filed"));
    expect(screen.queryByText("Have you filed an I-485?")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /It isn.t yours to keep yet/ })).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("I-140 approved"));
    expect(screen.queryByText("When did USCIS receive it?")).not.toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Yes, still pending"));
    expect(screen.getByText("When did USCIS receive it?")).toBeInTheDocument();
  });

  it("offers the work permit answer only with a pending I-485", () => {
    render(<JobChangeCheck />);
    expect(screen.queryByLabelText(/Only my work permit/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Yes, still pending"));
    expect(screen.getByLabelText(/Only my work permit/)).toBeInTheDocument();
  });

  it("dates the 60 days from a typed last paid day", () => {
    render(<JobChangeCheck />);
    fireEvent.change(screen.getByLabelText("Last paid day, if you know it"), { target: { value: "2026-11-20" } });
    expect(screen.getByText("January 19, 2027")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Your status can last to January 19, 2027 at the latest/ })).toBeInTheDocument();
  });

  it("asks when a withdrawal came only for an approved I-140 the employer withdrew", () => {
    render(<JobChangeCheck />);
    expect(screen.queryByText(/By then, had it been approved 180 days/)).not.toBeInTheDocument();
    fireEvent.click(screen.getAllByLabelText("Yes")[0]!);
    expect(screen.getByText(/By then, had it been approved 180 days/)).toBeInTheDocument();
  });

  it("ends with the next steps, the last one an attorney's check", () => {
    render(<JobChangeCheck />);
    const steps = screen.getAllByRole("listitem").filter((li) => li.closest("ol"));
    expect(steps.at(-1)).toHaveTextContent(/immigration attorney/);
  });
});
