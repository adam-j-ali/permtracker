import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import { PagedList } from "../paged-list";

const screenIs = (narrow: boolean) =>
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: narrow && q.includes("max-width"), media: q, addEventListener: () => {}, removeEventListener: () => {} }));
afterEach(() => vi.unstubAllGlobals());

/** The reviews on the page, without the pager's own list of page buttons. */
const shown = () => screen.queryAllByText(/^Review \d+$/).map((el) => el.textContent);

const items = (n: number) => Array.from({ length: n }, (_, i) => ({ id: i + 1, name: `Review ${i + 1}` }));
const list = (n: number) => (
  <PagedList items={items(n)} noun="reviews" label="Reviews waiting" listClassName="space-y-4" render={(r) => <li key={r.id}>{r.name}</li>} />
);

describe("PagedList", () => {
  it("shows 25 on a wide screen, then the next page", () => {
    // Arrange
    screenIs(false);
    render(list(30));
    // Assert: one page drawn, with where it is
    expect(shown()).toHaveLength(25);
    expect(screen.getByText("1 to 25 of 30 reviews")).toBeTruthy();
    // Act
    fireEvent.click(screen.getByRole("button", { name: /next/i }));
    // Assert
    expect(shown()).toEqual(["Review 26", "Review 27", "Review 28", "Review 29", "Review 30"]);
  });

  it("shows 10 on a phone, and the reader can ask for more per page", () => {
    screenIs(true);
    render(list(30));
    expect(shown()).toHaveLength(10);
    fireEvent.click(screen.getByRole("button", { name: "All 30 on one page" }));
    expect(shown()).toHaveLength(30);
  });

  it("names its pager, and draws no pages for a list that fits one", () => {
    screenIs(false);
    render(list(3));
    expect(shown()).toHaveLength(3);
    expect(screen.queryByRole("navigation", { name: "Reviews waiting" })).toBeNull();
  });

  it("draws nothing at all for an empty list", () => {
    screenIs(false);
    const { container } = render(list(0));
    expect(container.querySelector("ul")).toBeNull();
  });
});
