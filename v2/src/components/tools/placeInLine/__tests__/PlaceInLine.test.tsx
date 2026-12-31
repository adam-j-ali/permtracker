import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { GreenCardLine } from "@/components/tools/GreenCardLine";
import { I485QueuePosition } from "@/components/tools/I485QueuePosition";
import { PlaceInLineAnswer } from "../PlaceInLineAnswer";
import { PlaceInLineForm, PlaceInLineProvider } from "../PlaceInLineContext";
import { CELLS } from "@/lib/i485/__tests__/cells.fixture";
import { computeI485Position } from "@/lib/i485/position";
import { lineSnapshot } from "@/lib/__tests__/greenCardLine.fixture";
import { estimateLine, rangeText } from "@/lib/greenCardLine";
import { plausibleRange } from "@/lib/greenCardLineCompare";
import type { BulletinMonth, PaceBasis } from "@/lib/perm";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

/**
 * The place-in-line page asks once and every part answers from that one ask: the answer at the top, the people ahead
 * and the I-485s pending. An old link's query opens it on the same line and date.
 */

const BULLETINS: BulletinMonth[] = [
  {
    bulletinMonth: "2026-09",
    finalAction: { EW3: { worldwide: "01APR22" }, EB2: { india: "01JAN13", worldwide: "C" } },
    datesForFiling: { EW3: { worldwide: "01JAN23" }, EB2: { india: "15JAN15", worldwide: "C" } },
  },
];
const moving = (iso: string, movedDays: number): PaceBasis => ({ latest: { kind: "date", iso }, movedDays, spanMonths: 12, retrogressions: [] });
const PACE = { "EW3|worldwide": moving("2022-04-01", 180), "EB2|india": moving("2013-01-01", 90) };
const FILING_PACE = { "EW3|worldwide": moving("2023-01-01", 365), "EB2|india": moving("2015-01-15", 120) };
const OPTIONS = [
  { country: "India", categories: ["EB1", "EB2", "EB3"] },
  { country: "Rest of the World", categories: ["EB2"] },
  { country: "Philippines", categories: ["CRW"] },
];

function renderPage({ snapshot = lineSnapshot(), bulletins = BULLETINS } = {}) {
  return render(
    <PlaceInLineProvider categories={["EB1", "EB2", "EB3", "EW3", "CRW"]}>
      <PlaceInLineForm />
      <PlaceInLineAnswer
        bulletins={bulletins}
        uscis={{ month: "2026-09", employment: "Dates for Filing" }}
        pace={PACE}
        filingPace={FILING_PACE}
        paceMonth="2026-09"
        check={null}
        snapshot={snapshot}
        cells={CELLS}
        i485AsOf="2026-08-05"
        today="2026-12-13"
      />
      <section data-testid="line">
        <GreenCardLine snapshot={snapshot} pace={PACE} filingPace={FILING_PACE} paceMonth="2026-09" today="2026-12-13" />
      </section>
      <section data-testid="i485">
        <I485QueuePosition cells={CELLS} options={OPTIONS} asOf="2026-08-05" trend={[]} />
      </section>
    </PlaceInLineProvider>,
  );
}

const answer = () => document.querySelector("[data-answer]") as HTMLElement;
/** One tile of the answer, by its label (a label can hold a program name kept whole, so its words span elements). */
const tile = (label: string) => {
  const dt = [...answer().querySelectorAll("dt")].find((d) => d.textContent?.includes(label));
  if (!dt) throw new Error(`no tile labelled ${label}`);
  return dt.parentElement as HTMLElement;
};

beforeEach(() => window.history.replaceState(null, "", "/tools/i485-queue-position"));

describe("the place-in-line page", () => {
  it("asks once: the people-ahead and I-485 parts keep no boxes of their own", () => {
    // Act
    renderPage();
    // Assert
    expect(screen.getAllByLabelText(/priority date/i)).toHaveLength(1);
    expect(screen.getAllByLabelText(/^category$/i)).toHaveLength(1);
    expect(screen.queryByLabelText(/priority date year/i)).not.toBeInTheDocument();
  });

  it("opens an old green card line link on its line and date, and answers at the top", async () => {
    // Arrange
    window.history.replaceState(null, "", "/tools/i485-queue-position?category=EW3&country=worldwide&pd=2024-06-01");
    const expected = estimateLine({ category: "EW3", country: "worldwide", priorityDate: "2024-06-01" }, lineSnapshot());
    if (expected.kind !== "estimate") throw new Error("fixture should give an estimate");
    const shown = plausibleRange(expected);
    // Act
    renderPage();
    // Assert
    await waitFor(() => expect(screen.getByLabelText(/priority date/i)).toHaveValue("2024-06-01"));
    expect(screen.getByLabelText(/^category$/i)).toHaveValue("EW3");
    expect(screen.getByRole("heading", { level: 2, name: /^Not current yet: 2\.2 years behind the final action date$/ })).toBeInTheDocument();
    expect(within(tile("People ahead of you")).getByText(rangeText(shown.low, shown.high))).toBeInTheDocument();
    // The part below counts the same people for the same date.
    expect(within(screen.getByTestId("line")).getByText(rangeText(shown.low, shown.high))).toBeInTheDocument();
    // The filing chart for USCIS's month, against the date.
    expect(tile("Can you file an I-485 now?").textContent).toMatch(/Not yet Your date is 17 months past its cutoff/);
  });

  it("opens an old I-485 link, read in USCIS's spellings and a year and month, with the I-485s ahead", async () => {
    // Arrange
    window.history.replaceState(null, "", "/tools/i485-queue-position?country=India&category=EB2&year=2014&month=6");
    const ahead = computeI485Position(CELLS, "India", "EB2", 2014, 6)!;
    const words = ahead.low === ahead.high ? ahead.low.toLocaleString("en-US") : `${ahead.low.toLocaleString("en-US")} to ${ahead.high.toLocaleString("en-US")}`;
    // Act
    renderPage();
    // Assert
    await waitFor(() => expect(screen.getByLabelText(/priority date/i)).toHaveValue("2014-06-01"));
    expect(screen.getByLabelText(/country of birth/i)).toHaveValue("india");
    expect(within(tile("I-485s pending ahead")).getByText(words)).toBeInTheDocument();
    expect(tile("Can you file an I-485 now?").textContent).toMatch(/Yes, by the date/);
    expect(screen.getByRole("heading", { level: 2, name: "Not current yet: 17 months behind the final action date" })).toBeInTheDocument();
    // The I-485 part below answers for the same line and month.
    expect(within(screen.getByTestId("i485")).getByText(/India, EB-2 advanced degree, June 2014/)).toBeInTheDocument();
  });

  it("says current, with nobody counted ahead, for a date before the final action date", async () => {
    // Arrange
    window.history.replaceState(null, "", "/tools/i485-queue-position?category=EW3&country=worldwide&pd=2021-12-15");
    // Act
    renderPage();
    // Assert
    expect(await screen.findByRole("heading", { level: 2, name: "Your priority date is current" })).toBeInTheDocument();
    expect(within(tile("People ahead of you")).getByText("None")).toBeInTheDocument();
    expect(within(tile("When it should come current")).getByText("Now")).toBeInTheDocument();
  });

  it("never calls a date current in a month the chart prints U, however early it is", async () => {
    // Arrange
    window.history.replaceState(null, "", "/tools/i485-queue-position?category=EW3&country=worldwide&pd=2021-12-15");
    const snapshot = lineSnapshot();
    const latest = snapshot.latest!;
    snapshot.latest = {
      ...latest,
      finalAction: { ...latest.finalAction, EW3: { ...latest.finalAction.EW3, worldwide: { kind: "unavailable" } } },
      lastDated: { ...latest.lastDated, EW3: { ...latest.lastDated.EW3, worldwide: { iso: "2022-04-01", month: "2026-08" } } },
    };
    const bulletins = [{ ...BULLETINS[0]!, finalAction: { EW3: { worldwide: "U" } } }];
    // Act
    renderPage({ snapshot, bulletins });
    // Assert: the top and the part below say the same thing.
    expect(await screen.findByRole("heading", { level: 2, name: "No visa numbers in this line this month" })).toBeInTheDocument();
    expect(within(screen.getByTestId("line")).getByText("No visa numbers in this line this month")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/your priority date is current|current on the final action chart/i);
  });

  it("answers for the whole line before a date is typed, and compares nothing to the reader", async () => {
    // Arrange
    window.history.replaceState(null, "", "/tools/i485-queue-position?category=EW3&country=worldwide");
    const expected = estimateLine({ category: "EW3", country: "worldwide", priorityDate: "2026-12-13" }, lineSnapshot());
    if (expected.kind !== "estimate") throw new Error("fixture should give an estimate");
    const shown = plausibleRange(expected);
    // Act
    renderPage();
    // Assert
    expect(await screen.findByRole("heading", { level: 2, name: "Current for priority dates before April 1, 2022" })).toBeInTheDocument();
    expect(within(tile("People in the whole line")).getByText(rangeText(shown.low, shown.high))).toBeInTheDocument();
    expect(within(answer()).queryByText(/your date is|current: |needs your date/i)).not.toBeInTheDocument();
  });

  it("withholds every comparison for a date in the future", async () => {
    // Arrange
    window.history.replaceState(null, "", "/tools/i485-queue-position?category=EB2&country=india&pd=2027-05-25");
    // Act
    renderPage();
    // Assert
    expect(await screen.findByRole("heading", { level: 2, name: "That priority date is in the future" })).toBeInTheDocument();
    expect(within(tile("People ahead of you")).getByText("Needs your date")).toBeInTheDocument();
  });

  it("says plainly when the count of people ahead doesn't cover the line", async () => {
    // Arrange
    window.history.replaceState(null, "", "/tools/i485-queue-position?category=CRW&country=philippines&pd=2020-01-01");
    // Act
    renderPage();
    // Assert
    expect(await within(answer()).findByText("Not counted here")).toBeInTheDocument();
    expect(screen.getByTestId("line").textContent).toMatch(/This count covers EB-2, EB-3 and EB-3 Other Workers/);
  });

  it("writes one shape to the address once the reader changes something, and leaves a shared link alone until then", async () => {
    // Arrange
    window.history.replaceState(null, "", "/tools/i485-queue-position?country=India&category=EB2&year=2014&month=6&releases=2");
    renderPage();
    await waitFor(() => expect(screen.getByLabelText(/priority date/i)).toHaveValue("2014-06-01"));
    expect(window.location.search).toBe("?country=India&category=EB2&year=2014&month=6&releases=2");
    // Act
    fireEvent.change(screen.getByLabelText(/^category$/i), { target: { value: "EB3" } });
    // Assert
    await waitFor(() => expect(window.location.search).toBe("?releases=2&category=EB3&country=india&pd=2014-06-01"));
  });
});
