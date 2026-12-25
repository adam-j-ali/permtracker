import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";

import { BulletinBoard } from "../BulletinBoard";
import { PlaceInLineProvider } from "@/components/tools/placeInLine/PlaceInLineContext";
import type { BulletinBoardSummary as Board, BoardCellSummary as BoardCell } from "@/lib/db/bulletin";

/**
 * The board's job is a comparison, so what it must never do is show a pace
 * next to a queue that has no pace and let the reader assume the blank means
 * zero. Every cell that cannot be measured is listed with the reason.
 */

function cell(over: Partial<BoardCell> & Pick<BoardCell, "category" | "country">): BoardCell {
  return {
    latest: { kind: "date", iso: "2014-01-01" },
    latestMonth: "2026-09",
    movedDays: 610,
    spanMonths: 35,
    pace: 0.57,
    retrogressions: [],
    ...over,
  };
}

function board(cells: BoardCell[]): Board {
  return {
    firstMonth: "2023-10",
    measuredFrom: "2014-10",
    lastMonth: "2026-09",
    bulletinCount: 36,
    categories: [...new Set(cells.map((c) => c.category))],
    finalAction: cells,
    datesForFiling: [
      cell({ category: "EB2", country: "india", pace: 1.4, latest: { kind: "current" } }),
    ],
  };
}

describe("BulletinBoard: the pace", () => {
  it("ranks the queues and says how many lost ground", () => {
    render(
      <BulletinBoard
        board={board([
          cell({ category: "EB3", country: "india", pace: 0.57 }),
          cell({ category: "EB1", country: "india", pace: 1.98 }),
          cell({ category: "EB2", country: "china", pace: 0.66 }),
        ])}
      />,
    );
    expect(screen.getByText("23.8 months")).toBeInTheDocument();
    // The count is the finding: forward movement is not the same as a
    // shortening queue, and most of these queues lengthened.
    expect(screen.getByText(/2 of the 3 lines measured here moved less than 12 months a year/)).toBeInTheDocument();
    // The header says it from the same count and names the window the paces are measured over.
    expect(screen.getByText(/Measured from October 2014 to September 2026, 2 of the 3 queues with a pace moved slower than that\./)).toBeInTheDocument();
  });

  it("keeps a queue whose cutoff moved back inside its track, and says it moved back", () => {
    // Arrange: a negative pace, the cutoff behind where it started
    const { container } = render(
      <BulletinBoard board={board([cell({ category: "EB3", country: "china", pace: -0.4, movedDays: -240 })])} />,
    );
    // Act
    const row = [...container.querySelectorAll<HTMLElement>("li[data-tip]")].find((li) => /China/.test(li.textContent ?? ""))!;
    // Assert: no bar at all, and the words say which way
    expect(row.querySelector(".bg-chart-blue")).toBeNull();
    expect(row.textContent).toContain("back 4.8 months");
    expect(row.getAttribute("data-tip")).toMatch(/Moved back 4\.8 months a year/);
    // The days it moved are counted as lost, never as a negative gain.
    expect(row.getAttribute("data-tip")).toMatch(/240 cutoff days lost over 35 months/);
    expect(row.getAttribute("data-tip")).not.toMatch(/-240|gained/);
  });

  it("puts the fastest queue first", () => {
    const { container } = render(
      <BulletinBoard
        board={board([
          cell({ category: "EB3", country: "india", pace: 0.57 }),
          cell({ category: "EB1", country: "india", pace: 1.98 }),
        ])}
      />,
    );
    const rows = [...container.querySelectorAll("li[data-tip]")];
    expect(rows[0]!.textContent).toContain("23.8 months");
  });

  it("puts the line picked on the page first, in lime", () => {
    const { container } = render(
      <PlaceInLineProvider categories={["EB2", "EB3"]}>
        <BulletinBoard board={board([cell({ category: "EB1", country: "india", pace: 1.98 }), cell({ category: "EB2", country: "india", pace: 0.57 })])} />
      </PlaceInLineProvider>,
    );
    const rows = [...container.querySelectorAll("li[data-tip]")];
    expect(rows[0]!.textContent).toContain("The line you picked");
    expect(rows[0]!.querySelector(".bg-primary")).not.toBeNull();
    expect(rows[1]!.querySelector(".bg-primary")).toBeNull();
  });

  it("lists a withheld queue with its reason instead of dropping it", () => {
    // Dropping it silently would make the chart look like the whole board
    // when it is a subset of it.
    render(
      <BulletinBoard
        board={board([
          cell({ category: "EB2", country: "india", pace: null, latest: { kind: "unavailable" } }),
          cell({ category: "EB1", country: "worldwide", pace: null, movedDays: null, latest: { kind: "current" } }),
        ])}
      />,
    );
    const heading = screen.getByText(/queues with no pace to report/i);
    const block = heading.closest("div")!;
    expect(within(block).getByText(/EB-2 India/)).toBeInTheDocument();
    expect(within(block).getByText(/was closed in September 2026/)).toBeInTheDocument();
    expect(within(block).getByText(/published no cutoff date in this window/)).toBeInTheDocument();
  });

  it("reports a shut queue's movement without reporting its pace", () => {
    render(
      <BulletinBoard
        board={board([
          cell({ category: "EB2", country: "india", pace: null, movedDays: 609, latest: { kind: "unavailable" } }),
        ])}
      />,
    );
    expect(screen.getByText(/after advancing 1 year 8 months/)).toBeInTheDocument();
    expect(screen.queryByText(/months a year$/)).not.toBeInTheDocument();
  });
});

describe("BulletinBoard: the table", () => {
  it("names the two non-date states in words, not by colour alone", () => {
    render(
      <BulletinBoard
        board={board([
          cell({ category: "EB1", country: "worldwide", latest: { kind: "current" }, pace: null, movedDays: null }),
          cell({ category: "EB2", country: "india", latest: { kind: "unavailable" }, pace: null }),
        ])}
      />,
    );
    const table = screen.getByRole("table");
    expect(within(table).getByText("Current")).toBeInTheDocument();
    expect(within(table).getByText("Closed")).toBeInTheDocument();
  });

  it("marks a country the archive does not publish for a category", () => {
    // Two categories, one country each, so every row has a hole in it. A
    // blank cell reads as a zero.
    render(
      <BulletinBoard
        board={board([
          cell({ category: "EB1", country: "india" }),
          cell({ category: "EB2", country: "china" }),
        ])}
      />,
    );
    expect(screen.getAllByText("Not held").length).toBe(2);
  });
});

describe("BulletinBoard: the chart switch", () => {
  it("re-reads the whole board when the chart changes", () => {
    render(
      <BulletinBoard
        board={board([cell({ category: "EB3", country: "india", pace: 0.57 })])}
      />,
    );
    expect(screen.getByText("6.8 months")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /dates for filing/i }));
    expect(screen.queryByText("6.8 months")).not.toBeInTheDocument();
    expect(screen.getByText("16.8 months")).toBeInTheDocument();
  });
});
