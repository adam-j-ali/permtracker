import { describe, expect, it, vi } from "vitest";

const capture = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analytics", () => ({ analytics: { capture } }));
import { fireEvent, render, screen } from "@testing-library/react";

import { VisaChooser } from "../VisaChooser";

/** The rules are pinned in `lib/visaChooser.test.ts`; these pin what the reader sees and can reach. */
describe("VisaChooser", () => {
  it("says it isn't legal advice before any answer", () => {
    render(<VisaChooser />);
    expect(screen.getByText(/isn.t legal advice/)).toBeInTheDocument();
  });

  it("starts on a bachelor's job and names EB-3 with its facts", () => {
    render(<VisaChooser />);
    expect(screen.getByRole("heading", { name: "One category could fit you" })).toBeInTheDocument();
    expect(screen.getByText("EB-3, professional or skilled worker")).toBeInTheDocument();
    expect(screen.getByText(/8 CFR 204\.5\(l\)/)).toBeInTheDocument();
  });

  it("hides the job question when nobody is sponsoring, and explains the two routes left", () => {
    render(<VisaChooser />);
    fireEvent.click(screen.getByLabelText("Nobody, I'd file for myself"));
    expect(screen.queryByText("What does the job require at minimum?")).not.toBeInTheDocument();
    // The note keeps program names whole (KeepWhole spans), so it is read by its item's whole text.
    expect(screen.getAllByRole("listitem").some((li) => /EB-1A and the national interest waiver/.test(li.textContent ?? ""))).toBe(true);
  });

  it("links each category to its bulletin line and, for EB-2 and EB-3, the people ahead, for the chosen country", () => {
    render(<VisaChooser />);
    fireEvent.change(screen.getByLabelText("Country of chargeability"), { target: { value: "india" } });
    expect(screen.getByRole("link", { name: /This line in the bulletin/ })).toHaveAttribute("href", "/visa-bulletin/categories/eb3-india");
    expect(screen.getByRole("link", { name: /People ahead in it/ })).toHaveAttribute("href", "/tools/i485-queue-position?category=EB3&country=india");
  });

  it("links the national interest waiver to how long it takes at USCIS, and only that category", () => {
    render(<VisaChooser />);
    expect(screen.queryByRole("link", { name: /How long USCIS takes/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Nobody, I'd file for myself"));
    fireEvent.click(screen.getByLabelText("A master's degree or doctorate"));
    fireEvent.click(screen.getByLabelText(/substantial merit and national importance/));
    expect(screen.getByText("EB-2 national interest waiver")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /How long USCIS takes/ })).toHaveAttribute("href", "/niw-processing-time");
    fireEvent.click(screen.getByLabelText(/sustained national or international acclaim/));
    expect(screen.getByText("EB-1A, extraordinary ability")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /How long USCIS takes/ })).toHaveLength(1);
  });

  it("offers no people-ahead link for EB-1, which the green card line doesn't cover", () => {
    render(<VisaChooser />);
    fireEvent.click(screen.getByLabelText("Nobody, I'd file for myself"));
    fireEvent.click(screen.getByLabelText(/sustained national or international acclaim/));
    expect(screen.getByText("EB-1A, extraordinary ability")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /People ahead in it/ })).not.toBeInTheDocument();
  });

  it("counts once, after an answer changes, whether a fit skips PERM and which page sent the visitor", async () => {
    vi.useFakeTimers();
    window.history.replaceState(null, "", "/tools/which-green-card?from=perm");
    capture.mockClear();
    render(<VisaChooser />);
    // Nothing is counted for a visitor who hasn't answered.
    vi.advanceTimersByTime(3000);
    expect(capture).not.toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText("Nobody, I'd file for myself"));
    vi.advanceTimersByTime(3000);
    expect(capture).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledWith("skip_check_result", expect.objectContaining({ from: "perm", skip: expect.any(Boolean) }));
    fireEvent.click(screen.getByLabelText("Nobody, I'd file for myself"));
    vi.advanceTimersByTime(3000);
    expect(capture).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});

describe("VisaChooser with the newest bulletin", () => {
  it("shows each fit's line for the chosen country: a date, current, or unavailable", () => {
    render(<VisaChooser bulletin={{ month: "2026-12", finalAction: { EB3: { worldwide: "01APR24", india: "U" } } }} />);
    expect(screen.getByText(/Its line for .*December 2026 bulletin/)).toBeInTheDocument();
    expect(screen.getByText("Apr 1, 2024")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Country of chargeability"), { target: { value: "india" } });
    expect(screen.getByText("Unavailable")).toBeInTheDocument();
  });
});
