import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import { PremiumStatusCard } from "../PremiumStatusCard";

/**
 * A receipt's premium card: a last day that's wrong would send someone to USCIS too early or let a refund go unasked,
 * so the days and the owed line are held here (the clock is premiumClock, convex/lib/perm).
 */
const changed = { status: "Case Was Changed To A Premium Processing Case", grp: "waiting", uscOn: null };

/** A paragraph's whole text: program names are wrapped in their own spans (KeepWhole). */
const para = (re: RegExp) => screen.getByText((_, el) => el?.tagName === "P" && re.test(el.textContent ?? ""));

describe("PremiumStatusCard", () => {
  it("gives an I-129's last day, counted from the page's first showing, as the latest it can be", () => {
    render(
      <PremiumStatusCard form="I-129" status={changed.status} visits={[{ ...changed, firstSeen: "2026-12-01" }]} today="2026-12-14" />,
    );
    expect(screen.getByText(/end on Tuesday, December 22, 2026 at the latest/)).toBeInTheDocument();
    expect(screen.getByText(/6 business days left/)).toBeInTheDocument();
  });

  it("says the fee is owed back once the last day passes with nothing on the page, and how to ask", () => {
    render(
      <PremiumStatusCard form="I-129" status={changed.status} visits={[{ ...changed, firstSeen: "2026-11-23" }]} today="2026-12-16" />,
    );
    expect(screen.getByText(/ended on Tuesday, December 15, 2026 at the latest/)).toBeInTheDocument();
    expect(screen.getByText(/866-315-5718/)).toBeInTheDocument();
  });

  it("keeps an I-140's owed line conditional while the 45-day period still runs", () => {
    render(
      <PremiumStatusCard
        form="I-140"
        status="Premium Processing Clock Started for My Case"
        visits={[{ status: "Premium Processing Clock Started for My Case", grp: "waiting", firstSeen: "2026-11-24", uscOn: "2026-11-23" }]}
        today="2026-12-16"
      />,
    );
    expect(para(/^If it's a 15-day I-140, USCIS's 15 business days ended on Tuesday, December 15, 2026 with/)).toBeInTheDocument();
    expect(para(/45 business days, to Friday, January 29, 2027/)).toBeInTheDocument();
  });

  it("draws nothing for a receipt that never showed a premium status", () => {
    const { container } = render(
      <PremiumStatusCard form="I-485" status="Case Was Received" visits={[{ status: "Case Was Received", grp: "waiting", firstSeen: "2026-12-01", uscOn: null }]} today="2026-12-14" />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
