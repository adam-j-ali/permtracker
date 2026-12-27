/**
 * The case page's immigration court card (convex/lib/courtHearings.ts): the court, linked to its page, the hearings
 * ahead soonest first with how far off each is, then the ones past. It shows only once the case has a court or a
 * hearing, and only while the Privacy Policy names them (HEARING_DATES_OPEN).
 */
import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addDays, format } from "date-fns";

import { resetCourtList } from "@/lib/courtList";
import type { CaseDetailData } from "../case-detail-types";

const flag = vi.hoisted(() => ({ open: true }));
vi.mock("@convex/lib/courtHearings", async (importOriginal) => {
  const real = await importOriginal<typeof import("@convex/lib/courtHearings")>();
  return {
    ...real,
    get HEARING_DATES_OPEN() {
      return flag.open;
    },
  };
});

import { CourtHearingsCard } from "../CourtHearingsCard";

const day = (n: number) => format(addDays(new Date(), n), "yyyy-MM-dd");
const caseOf = (over: Partial<CaseDetailData>) => ({ _id: "case123", ...over }) as unknown as CaseDetailData;

beforeEach(() => {
  resetCourtList();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify([{ slug: "miami-florida", name: "Miami, Florida", code: "MIA" }]), { status: 200 })),
  );
});
afterEach(() => {
  flag.open = true;
  vi.unstubAllGlobals();
});

describe("the immigration court card", () => {
  it("names the court by its page, and lists the hearings ahead soonest first, then the past ones", async () => {
    render(
      <CourtHearingsCard
        caseData={caseOf({
          immigrationCourt: "miami-florida",
          courtHearings: [
            { id: "hearing-1-b", date: day(30), kind: "individual" },
            { id: "hearing-1-a", date: day(0), kind: "master" },
            { id: "hearing-1-c", date: day(-40), kind: "master" },
          ],
        })}
      />,
    );
    const court = await screen.findByRole("link", { name: "Miami, Florida" });
    expect(court).toHaveAttribute("href", "/immigration-courts/miami-florida");
    // The court search takes EOIR's code, never the page's address segment.
    expect(screen.getByRole("link", { name: "How cases at this court ended" })).toHaveAttribute("href", "/immigration-courts/explore?court=MIA&group_by=outcome");
    const lists = screen.getAllByRole("list");
    expect(within(lists[0]!).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      expect.stringMatching(/Master calendar hearing.*Today/),
      expect.stringMatching(/Individual hearing \(merits\).*In 30 days/),
    ]);
    expect(screen.getByText("Past hearings")).toBeInTheDocument();
    expect(within(lists[1]!).getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Put hearings on your calendar in Settings" })).toHaveAttribute(
      "href",
      "/settings?tab=calendar-sync",
    );
  });

  it("says a saved Notice to Appear day, the one fact that can be all a case holds", () => {
    render(<CourtHearingsCard caseData={caseOf({ noticeToAppearDate: "2026-05-04" })} />);
    expect(screen.getByText("Notice to Appear:").parentElement).toHaveTextContent("Notice to Appear: May 4, 2026");
  });

  it("shows nothing for a case with no court and no hearing", () => {
    const { container } = render(<CourtHearingsCard caseData={caseOf({ courtHearings: [] })} />);
    expect(container).toBeEmptyDOMElement();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("says a missed hearing's order, and the last day to ask to reopen it, before and after that day", () => {
    const missed = (n: number) => caseOf({ judgeOutcome: "absentia", asylumJudgeDecisionDate: day(n), courtHearings: [] });
    const { rerender } = render(<CourtHearingsCard caseData={missed(-10)} />);
    expect(screen.getByText(/has to be filed by/)).toHaveTextContent(format(addDays(new Date(), 170), "MMM d, yyyy"));
    expect(screen.queryByText(/Add the next one/)).toBeNull();
    rerender(<CourtHearingsCard caseData={missed(-180)} />);
    expect(screen.getByText(/has to be filed by/)).toHaveTextContent(format(new Date(), "MMM d, yyyy"));
    rerender(<CourtHearingsCard caseData={missed(-181)} />);
    expect(screen.getByText(/The 180 days to ask to reopen/)).toHaveTextContent(/no time limit/);
    rerender(<CourtHearingsCard caseData={caseOf({ judgeOutcome: "removal", asylumJudgeDecisionDate: day(-10) })} />);
    expect(screen.queryByText(/reopen/)).toBeNull();
  });

  it("shows nothing while the Privacy Policy doesn't name them", () => {
    flag.open = false;
    const { container } = render(
      <CourtHearingsCard caseData={caseOf({ immigrationCourt: "miami-florida", courtHearings: [{ id: "hearing-1-a", date: day(5), kind: "master" }] })} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
