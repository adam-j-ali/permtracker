/**
 * The live-queue module's job is to say something the rest of the page
 * cannot, without ever implying the two sources can be added together.
 *
 * Each case here is a way that goes wrong on a real page: a zero printed over
 * an entity the tracker has never seen, a stage code shown without its
 * meaning, a count shown without its denominator.
 */
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { EntityPending } from "@/lib/db/entityDetail";

import { LiveQueueBand } from "../LiveQueueBand";

function pending(over: Partial<EntityPending> = {}): EntityPending {
  return {
    tracked: 1769,
    pending: 1768,
    stages: [{ status: "APPLICATION ON HOLD", n: 1768 }],
    oldest: "2025-12-17",
    ...over,
  };
}

describe("LiveQueueBand", () => {
  it("states the pending count, and not the tracker's total", () => {
    const { container } = render(
      <LiveQueueBand pending={pending()} subject="sponsor" asOf="2026-08-26" />,
    );
    // Scoped to the display figure. The number is echoed in the stage row and
    // twice in the caption, so an unscoped text query matches four nodes.
    expect(container.querySelector(".text-5xl")?.textContent).toBe("1,768");
    expect(screen.getByText("Application On Hold")).toBeInTheDocument();
    // The tracker's own total isn't printed (the owner's call, Nov 1 2026):
    // the reader came for what is waiting, and the tracked total told them nothing they could use.
    expect(screen.queryByText(/1,769/)).not.toBeInTheDocument();
  });

  it("names the stage and explains it, rather than printing a status code", () => {
    render(
      <LiveQueueBand
        pending={pending({ stages: [{ status: "ANALYST REVIEW", n: 1768 }] })}
        subject="sponsor"
        asOf="2026-08-26"
      />,
    );
    expect(screen.getByText("Analyst Review")).toBeInTheDocument();
    expect(screen.getByText(/analyst has the application/i)).toBeInTheDocument();
  });

  it("renders nothing at all when the tracker holds no cases for the entity", () => {
    const { container } = render(
      <LiveQueueBand
        pending={pending({ tracked: 0, pending: 0, stages: [], oldest: null })}
        subject="sponsor"
        asOf="2026-08-26"
      />,
    );
    // Absence of data is not a zero. "0 waiting" over an entity the tracker
    // has never seen is a claim the data cannot support.
    expect(container).toBeEmptyDOMElement();
  });

  it("says nothing is waiting, rather than disappearing, when the queue is clear", () => {
    render(
      <LiveQueueBand
        pending={pending({ tracked: 42, pending: 0, stages: [], oldest: null })}
        subject="firm"
        asOf="2026-08-26"
      />,
    );
    expect(screen.getByText(/Nothing for this firm is waiting/)).toBeInTheDocument();
  });

  it("is one plain line, not a whole plate, when the page asks for it and the queue is clear", () => {
    render(
      <LiveQueueBand
        pending={pending({ tracked: 42, pending: 0, stages: [], oldest: null })}
        subject="sponsor"
        asOf="2026-08-26"
        compact
      />,
    );
    const line = screen.getByText(/Nothing for this sponsor is waiting/);
    expect(line.tagName).toBe("P");
    expect(line.textContent).toContain("as of August 26, 2026");
    expect(screen.queryByText("Waiting at DOL now")).toBeNull();
  });

  it("keeps its plate when cases are waiting, compact or not", () => {
    render(<LiveQueueBand pending={pending()} subject="sponsor" asOf="2026-08-26" compact />);
    expect(screen.getByText("Waiting at DOL now")).toBeInTheDocument();
  });

  it("dates the oldest case still waiting and ages it", () => {
    render(<LiveQueueBand pending={pending()} subject="sponsor" asOf="2026-08-26" />);
    expect(screen.getByText(/December 17, 2025/)).toBeInTheDocument();
    expect(screen.getByText(/months ago/)).toBeInTheDocument();
  });

  it("carries the tracker's own as-of date, not the disclosure files'", () => {
    render(<LiveQueueBand pending={pending()} subject="sponsor" asOf="2026-08-26" />);
    expect(screen.getByText(/DOL's case-status service, as of August 26, 2026/)).toBeInTheDocument();
  });

  it("gives each stage its true share even when one stage swamps the rest", () => {
    render(
      <LiveQueueBand
        pending={pending({
          tracked: 200,
          pending: 100,
          stages: [
            { status: "ANALYST REVIEW", n: 96 },
            { status: "RFI ISSUED", n: 3 },
            { status: "BALCA APPEALS", n: 1 },
          ],
        })}
        subject="sponsor"
        asOf="2026-08-26"
      />,
    );
    // A 1% part is a sliver of the ring: the true share beside its count is what the reader is given to read.
    expect(screen.getByText("96%")).toBeInTheDocument();
    // formatShareOf, the one rule for shares: one decimal under 10%.
    expect(screen.getByText("3.0%")).toBeInTheDocument();
    expect(screen.getByText("1.0%")).toBeInTheDocument();
  });

  it("keeps a space between a stage's share and its count", () => {
    const stages = [{ status: "ANALYST REVIEW", n: 1700 }, { status: "RFI ISSUED", n: 68 }];
    const { container } = render(<LiveQueueBand pending={pending({ stages })} subject="sponsor" asOf="2026-08-26" />);
    const row = [...container.querySelectorAll("li")].find((li) => /%/.test(li.textContent ?? ""))!;
    expect(row.textContent).toMatch(/Analyst Review 96% 1,700$/);
  });

  it("joins the smallest stages past five into one part, so the ring still adds up to every case waiting", () => {
    const stages = ["ANALYST REVIEW", "RFI ISSUED", "APPLICATION ON HOLD", "AUDIT REVIEW", "SUPERVISED RECRUITMENT", "BALCA APPEALS", "NRM ISSUED"].map((status, i) => ({ status, n: 100 - i }));
    const waiting = stages.reduce((n, s) => n + s.n, 0);
    const { container } = render(<LiveQueueBand pending={pending({ pending: waiting, tracked: waiting, stages })} subject="sponsor" asOf="2026-08-26" />);
    expect(container.querySelectorAll("svg path[data-tip]")).toHaveLength(5);
    expect(screen.getByText("3 other stages")).toBeInTheDocument();
    expect(screen.getByText("285")).toBeInTheDocument();
    expect(screen.getByText(/BALCA Appeals 95/i)).toBeInTheDocument();
  });

  it("never sets a total beside the waiting count to subtract from", () => {
    render(<LiveQueueBand pending={pending()} subject="sponsor" asOf="2026-08-26" />);
    // The two corpora have different as-of dates, and a sponsor's pending count
    // can exceed its lifetime decided filings, so no second total is printed.
    expect(screen.queryByText(/tracked/)).not.toBeInTheDocument();
    expect(screen.queryByText(/lifetime/)).not.toBeInTheDocument();
  });
});
