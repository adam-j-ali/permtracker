import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { EmployerStageRow } from "@/lib/employerStages";

/**
 * "Is my company suspended?", answered on the under-review page's first screen: a name picked in the box answers in
 * one line from the census: a held employer with its count and day, any other by what the record of its day shows, and
 * no such line from a census that can't see every held employer.
 */

const searchEntities = vi.fn();
vi.mock("@/lib/fetchEntities", () => ({ searchEntities }));
vi.mock("@/components/search/DidYouMean", () => ({
  DidYouMean: () => null,
  useNameSuggestions: () => ({ suggestions: [], loading: false, settled: true }),
}));

const { HoldCheck } = await import("../HoldCheck");

const row = (name: string, slug: string, byStatus: Record<string, number>, extra: Partial<EmployerStageRow> = {}): EmployerStageRow => {
  const pending = Object.values(byStatus).reduce((a, b) => a + b, 0);
  const review = pending - (byStatus["ANALYST REVIEW"] ?? 0);
  return { name, slug, pending, review, share: review / pending, byStatus, ...extra };
};

const kroger = row("THE KROGER CO.", "the-kroger-co", { "APPLICATION ON HOLD": 20 }, {
  holdSince: "2026-12-10",
  holdSinceCases: 20,
  holdUndated: 0,
  holdBeforeLog: 0,
});
const clean = row("Clean Co", "clean-co", { "ANALYST REVIEW": 900 });
const small = row("Small Held LLC", "small-held", { "APPLICATION ON HOLD": 2, "ANALYST REVIEW": 1 }, {
  holdSince: "2026-10-08",
  holdSinceCases: 2,
  holdUndated: 0,
  holdBeforeLog: 0,
});

const published = (slug: string, name: string) => ({ slug, name, total: 120, state: "OH" });
/** The answer's own live region (the box keeps its own status line for a failed search). */
const answer = () => document.querySelector<HTMLElement>("[data-hold-answer]")!;

function renderCheck(alsoHeld: EmployerStageRow[] | null = [small]) {
  return render(<HoldCheck employers={[kroger, clean]} alsoHeld={alsoHeld} asOf="2026-12-13" logFrom="2026-08-27" />);
}

async function pickFrom(typed: string, button: RegExp) {
  fireEvent.change(screen.getByRole("textbox", { name: "Employer name" }), { target: { value: typed } });
  fireEvent.click(await screen.findByRole("button", { name: button }, { timeout: 2000 }));
}

afterEach(() => {
  searchEntities.mockReset();
  window.localStorage.clear();
  window.history.replaceState(null, "", "/");
});

describe("HoldCheck", () => {
  it("says an employer's cases are slower than others filed when they were, and nothing about one the list leaves out", async () => {
    const { behindLine } = await import("@/lib/employerStages");
    const behind = { front: "2026-05", from: "2025-05", filed: 1000, waiting: 10, employers: [{ name: "Clean Co", slug: "clean-co", filed: 40, waiting: 12, expected: 0.4 }] };
    expect(behindLine("clean-co", behind)).toContain("12 of the 40 it filed in the year before May 2026");
    expect(behindLine("clean-co", behind)).toContain("fewer than 1 would be");
    expect(behindLine("the-kroger-co", behind)).toBeNull();
    expect(behindLine("clean-co", null)).toBeNull();
  });

  it("answers a held employer with its count and the day the hold began, and offers to follow it", async () => {
    // Arrange
    searchEntities.mockResolvedValue({ rows: [published("the-kroger-co", "The Kroger Co.")], live: [] });
    renderCheck();
    // Act
    await pickFrom("kroger", /The Kroger Co\./);
    // Assert
    await waitFor(() =>
      expect(answer()).toHaveTextContent("The Kroger Co.: 20 of 20 pending PERM cases on hold since December 10, 2026."),
    );
    expect(within(answer()).getByText(/as of December 13, 2026/)).toBeInTheDocument();
    // The same answer as one line to paste into a chat, dated, with the employer's page typed out.
    expect(screen.getByText(/DOL's case record, as of December 13, 2026\. permtracker\.app\/perm-employers\//)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Follow The Kroger Co." })).toHaveAttribute("href", "/perm-employers/the-kroger-co#follow");
  });

  it("says what DOL's record of its day shows for an employer with none held, from a census that lists every held employer", async () => {
    searchEntities.mockResolvedValue({ rows: [published("nobody-inc", "Nobody Inc")], live: [] });
    renderCheck();
    await pickFrom("nobody", /Nobody Inc/);
    await waitFor(() => expect(answer()).toHaveTextContent("Nobody Inc: DOL's record of December 13, 2026 doesn't show its PERM filings on hold."));
    // The day is said once, in the answer and in its line to paste.
    expect(answer()).not.toHaveTextContent(/as of|not on hold/);
    expect(screen.getByText(/filings on hold\. permtracker\.app\/perm-employers\//)).toBeInTheDocument();
  });

  it("finds an employer known only from DOL's live record, and a small one the census leaves out", async () => {
    searchEntities.mockResolvedValue({
      rows: [],
      live: [{ slug: "small-held", name: "Small Held LLC", cases: 3, pending: 3, latestFiling: "2026-09-01" }],
    });
    renderCheck();
    await pickFrom("small held", /Small Held LLC/);
    await waitFor(() => expect(answer()).toHaveTextContent("Small Held LLC: 2 of 3 pending PERM cases on hold since October 8, 2026."));
  });

  it("never says a hold isn't shown when the census can't see every held employer", async () => {
    searchEntities.mockResolvedValue({ rows: [published("nobody-inc", "Nobody Inc")], live: [] });
    renderCheck(null);
    await pickFrom("nobody", /Nobody Inc/);
    await waitFor(() => expect(answer()).toHaveTextContent("Nobody Inc isn't among the 2 employers this count lists"));
    expect(answer()).not.toHaveTextContent(/doesn't show/);
  });

  it("keeps a pick as a recent search that reopens this page with the employer picked", async () => {
    // Arrange
    searchEntities.mockResolvedValue({ rows: [published("the-kroger-co", "The Kroger Co.")], live: [] });
    window.history.replaceState(null, "", "/perm-employers/under-review");
    const first = renderCheck();
    await pickFrom("kroger", /The Kroger Co\./);
    const kept = JSON.parse(window.localStorage.getItem("pt:recent-searches") ?? "[]") as { label: string; href: string }[];
    expect(kept[0]).toMatchObject({ label: "The Kroger Co.", href: "/perm-employers/under-review?employer=The+Kroger+Co." });
    first.unmount();
    // Act: arrive at the kept address
    window.history.replaceState(null, "", kept[0]!.href);
    renderCheck();
    // Assert
    await waitFor(() => expect(answer()).toHaveTextContent("The Kroger Co.: 20 of 20 pending PERM cases on hold"), { timeout: 2000 });
    expect(searchEntities).toHaveBeenLastCalledWith("employer", "The Kroger Co.", { onlyLive: false });
  });

  it("says the search failed, never that the employer isn't on hold", async () => {
    searchEntities.mockRejectedValue(new Error("503"));
    renderCheck();
    fireEvent.change(screen.getByRole("textbox", { name: "Employer name" }), { target: { value: "kroger" } });
    expect(await screen.findByText(/couldn't be searched just now/, {}, { timeout: 2000 })).toBeInTheDocument();
    expect(answer()).toBeEmptyDOMElement();
  });
});
