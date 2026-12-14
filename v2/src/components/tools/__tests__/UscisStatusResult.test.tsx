import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { EXAMPLE_RECEIPTS } from "@/lib/uscis/exampleReceipts";

const RECEIPT = EXAMPLE_RECEIPTS[3]!;

vi.mock("@/lib/net/dataFetch", () => ({
  dataFetch: vi.fn(async () =>
    new Response(
      JSON.stringify({
        receipt: RECEIPT,
        status: {
          receipt: RECEIPT,
          formType: "I-485",
          statusText: "Case Is Being Actively Reviewed By USCIS",
          statusDesc: "We are actively reviewing your case.",
          submittedAt: "2026-03-02T00:00:00",
          modifiedAt: "2026-11-20T00:00:00",
          history: [{ date: "2026-03-05", text: "Case Was Received" }],
          seenAt: Date.parse("2026-12-08T15:00:00Z"),
          firstSeenAt: Date.parse("2026-12-01T15:00:00Z"),
          lastChangeAt: Date.parse("2026-12-01T15:00:00Z"),
        },
        source: "live",
        stale: false,
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    ),
  ),
}));

import { UscisStatusResult } from "../UscisStatusResult";

describe("the receipt lookup's answer", () => {
  it("names USCIS's date as the day this status was set, never as a last update", async () => {
    render(<UscisStatusResult receipt={RECEIPT} />);
    expect(await screen.findByText("Status set by USCIS")).toBeInTheDocument();
    expect(screen.queryByText(/Last updated by USCIS/)).not.toBeInTheDocument();
  });

  it("says what the status page can't show, and opens the account reader for it", async () => {
    render(<UscisStatusResult receipt={RECEIPT} />);
    expect(await screen.findByRole("heading", { name: "What this page can't show" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Read your account's updates" })).toHaveAttribute("href", "/uscis-account-reader");
  });
});
