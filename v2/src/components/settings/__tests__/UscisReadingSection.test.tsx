import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

let mine: unknown = undefined;
const turnOff = vi.fn(async () => ({ ok: true, message: "Turned off, and deleted 1 receipt it saved." }));
vi.mock("convex/react", () => ({ useQuery: () => mine, useMutation: () => turnOff }));

import UscisReadingSection from "../UscisReadingSection";

const read = { receipt: "IOE0000000000", form: "I-485", status: "Case Was Received", previousStatus: null, lastUpdate: { on: "2026-06-01", code: "FTA0" }, updates: 1, readAt: Date.UTC(2026, 10, 28, 20, 10), onCase: true };

afterEach(cleanup);

describe("UscisReadingSection", () => {
  it("shows nothing when nothing was saved and reading is off", () => {
    for (const v of [undefined, null, { open: false, on: false, reads: [] }, { open: true, on: false, reads: [] }]) {
      mine = v;
      const { container } = render(<UscisReadingSection />);
      expect(container.textContent).toBe("");
      cleanup();
    }
  });

  it("lists what was read and when, and turns off with what it saved deleted", async () => {
    mine = { open: true, on: true, consentVersion: "2026-11-29", consentedAt: Date.UTC(2026, 10, 27, 15), reads: [read] };
    render(<UscisReadingSection />);
    expect(screen.getByText(/Newest update FTA0, database checks received, on Jun 1, 2026/)).toBeTruthy();
    expect(screen.getByText(/^Saved 3:10 PM ET, Nov 28/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Turn off and delete what was saved" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/deleted 1 receipt/));
    expect(turnOff).toHaveBeenCalledWith({ deleteSaved: true });
  });

  it("lists what the reader saved, on its case or on none, and deletes it, with reading never turned on", async () => {
    mine = { open: false, on: false, consentedAt: null, reads: [{ ...read, caseId: "case1" }, { ...read, receipt: "IOE0000000001", form: "I-90", caseId: null }] };
    render(<UscisReadingSection />);
    expect(screen.getByRole("link", { name: "See the update on the case" }).getAttribute("href")).toBe("/cases/case1");
    expect(screen.getByText("Not on a case.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Delete everything saved" }));
    await waitFor(() => expect(turnOff).toHaveBeenLastCalledWith({ deleteSaved: true }));
  });

  it("says when USCIS signed the person out while reading with the tab closed, and when it's reading signed in", () => {
    const base = { open: true, on: true, consentVersion: "2026-11-29", consentedAt: Date.UTC(2026, 10, 27, 15), reads: [read], background: true };
    mine = { ...base, signedIn: false, sessionCheckedAt: Date.UTC(2026, 11, 9, 14, 10) };
    render(<UscisReadingSection />);
    expect(screen.getByText(/^USCIS signed you out \(checked 9:10 AM ET, Dec 9\)\. Open your USCIS account/)).toBeTruthy();
    cleanup();
    mine = { ...base, signedIn: true, sessionCheckedAt: Date.UTC(2026, 11, 9, 14, 10) };
    render(<UscisReadingSection />);
    expect(screen.getByText(/^Reading while the tab is closed: signed in to USCIS at the last check, 9:10 AM ET, Dec 9\.$/)).toBeTruthy();
  });
});
