/**
 * The typed receipt's answer, first on /uscis-case-status (Nov 29 2026): the sample's last status as a badge with
 * USCIS's words and its days, or, for a number not read yet, a card that says it's queued and when it shows.
 */
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const { ReceiptStatusCard } = await import("../ReceiptStatusCard");
const URL = "https://egov.uscis.gov/casestatus/landing.do";

describe("ReceiptStatusCard", () => {
  it("shows the sample's last status first: the group as a badge, USCIS's words, the form and both days", () => {
    const { container, getByRole } = render(
      <ReceiptStatusCard
        receipt="IOE0000000012"
        uscisUrl={URL}
        seen={{ form: "I-485", grp: "approved", status: "Case Was Approved", checked_on: "2026-11-24", since_on: "2026-11-20" }}
      />,
    );
    const text = container.textContent ?? "";
    expect(getByRole("heading", { level: 2 }).textContent).toBe("Case Was Approved");
    expect(text).toContain("Approved");
    expect(text).toContain("I-485");
    // Each date says who did what, in plain words: when we last looked, and when we first saw this status.
    expect(text).toMatch(/We last checked it\s*November 24, 2026/);
    expect(text).toMatch(/We first saw this status\s*November 20, 2026/);
    expect(text).toContain("USCIS's own page always shows today's status");
    expect(container.querySelector(".bg-soft-good")).not.toBeNull();
    const out = getByRole("link", { name: /Today's status on USCIS's site/ });
    expect(out.getAttribute("href")).toBe(URL);
    expect(out.getAttribute("target")).toBe("_blank");
    expect(getByRole("link", { name: "What this status means" }).getAttribute("href")).toBe("/uscis-case-statuses");
    expect(getByRole("link", { name: "How far people with your priority date have got" }).getAttribute("href")).toBe(
      "/green-card-timelines#your-date",
    );
  });

  it("links the priority date view only for a green card form", () => {
    const { queryByRole } = render(
      <ReceiptStatusCard
        receipt="IOE0000000012"
        uscisUrl={URL}
        seen={{ form: "N-400", grp: "waiting", status: "Case Was Received", checked_on: "2026-11-24", since_on: "2026-11-20" }}
      />,
    );
    expect(queryByRole("link", { name: /priority date/ })).toBeNull();
  });

  it("says a number not read yet is queued, when it shows, and offers the email and USCIS's own page", () => {
    const { container, getByRole } = render(<ReceiptStatusCard receipt="IOE0000000013" uscisUrl={URL} seen={null} />);
    const text = container.textContent ?? "";
    expect(text).toContain("Queued");
    expect(getByRole("heading", { level: 2 }).textContent).toBe("We haven't checked this number yet");
    expect(text).toContain("within about 20 minutes");
    expect(getByRole("link", { name: "Email me when it's in" }).getAttribute("href")).toBe("#watch");
    expect(getByRole("link", { name: /Today's status on USCIS's site/ }).getAttribute("href")).toBe(URL);
    expect(container.querySelector("[aria-live='polite']")).not.toBeNull();
  });
});
