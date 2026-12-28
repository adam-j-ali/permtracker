/**
 * The typed receipt's answer, first on /uscis-case-status (Nov 29 2026): the sample's last status as a badge with
 * USCIS's words and its days, or, for a number not read yet, a card that says it's queued and when it shows.
 */
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const { ReceiptStatusCard } = await import("../ReceiptStatusCard");
const URL = "https://egov.uscis.gov/casestatus/landing.do";
const YOUR_DATE = "How far people with your priority date have got";

describe("ReceiptStatusCard", () => {
  it("shows the sample's last status first: the group as a badge, USCIS's words, the form and both days", () => {
    const { container, getByRole, queryByRole } = render(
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
    expect(text).toContain("A followed receipt's change is emailed, usually within the hour. Follow this receipt");
    expect(container.querySelector(".bg-soft-good")).not.toBeNull();
    const out = getByRole("link", { name: /Today's status on USCIS's site/ });
    expect(out.getAttribute("href")).toBe(URL);
    expect(out.getAttribute("target")).toBe("_blank");
    expect(getByRole("link", { name: "What this status means" }).getAttribute("href")).toBe("/uscis-case-statuses/case-was-approved");
    expect(text).toContain("What to do: Watch the mail for the approval notice");
    // An approved I-485 has reached the end of that line.
    expect(queryByRole("link", { name: YOUR_DATE })).toBeNull();
  });

  it.each([
    ["I-140", "approved", true],
    ["I-485", "waiting", true],
    ["I-485", "denied", false],
  ])("sends an %s that's %s to the people with its priority date: %s", (form, grp, shown) => {
    const { queryByRole } = render(
      <ReceiptStatusCard
        receipt="IOE0000000012"
        uscisUrl={URL}
        seen={{ form, grp, status: "Case Was Received", checked_on: "2026-11-24", since_on: "2026-11-20" }}
      />,
    );
    expect(queryByRole("link", { name: YOUR_DATE })?.getAttribute("href") ?? null).toBe(shown ? "/green-card-timelines#your-date" : null);
  });

  it("says an I-485J's decision shows on the I-485's receipt, and says nothing of the kind for an I-485", () => {
    const j = render(
      <ReceiptStatusCard
        receipt="IOE0000000012"
        uscisUrl={URL}
        seen={{ form: "I-485J", grp: "waiting", status: "Case Was Received", checked_on: "2026-11-24", since_on: "2026-06-02" }}
      />,
    );
    expect(j.container.textContent).toContain("USCIS decides the I-485J together with your I-485");
    expect(j.getByRole("link", { name: "Look up that receipt" }).getAttribute("href")).toBe("/uscis-case-status");
    j.unmount();
    const own = render(
      <ReceiptStatusCard
        receipt="IOE0000000012"
        uscisUrl={URL}
        seen={{ form: "I-485", grp: "waiting", status: "Case Was Received", checked_on: "2026-11-24", since_on: "2026-06-02" }}
      />,
    );
    expect(own.container.textContent).not.toContain("decides the");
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
