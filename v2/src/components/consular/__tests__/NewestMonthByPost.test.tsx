import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { PostIssuedMonths, PostSummary } from "@/lib/db/consularPosts";
import { NewestMonthByPost } from "../NewestMonthByPost";

const post = (key: string) => ({ key, slug: key, name: key.toUpperCase() }) as unknown as PostSummary;
const POSTS = ["a", "b", "c", ...Array.from({ length: 12 }, (_, i) => `z${i + 10}`)].map(post);
const BY_MONTH: PostIssuedMonths = {
  months: ["2026-09", "2026-10"],
  // Two numbers a month: employment, then every immigrant visa.
  posts: {
    a: [500, 900, 5, 700],
    b: [0, 0, 40, 60],
    c: [9, 9, 0, 0],
    ...Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`z${i + 10}`, [0, 0, 0, 1]])),
  },
};
const firstNames = () => within(screen.getByRole("table")).getAllByRole("rowheader").slice(0, 2).map((c) => c.textContent?.trim());

describe("the newest month's visas by consulate", () => {
  it("counts that month alone, names it, and leads with employment visas", () => {
    render(<NewestMonthByPost posts={POSTS} byMonth={BY_MONTH} />);
    expect(screen.getByRole("heading", { name: "Visas each consulate issued in October 2026" })).toBeInTheDocument();
    expect(screen.getByText("14 consulates issued 772 immigrant visas, 45 of them employment-based.")).toBeInTheDocument();
    expect(firstNames()).toEqual(["B", "A"]);
    expect(screen.queryByRole("rowheader", { name: "C" })).toBeNull();
    expect(screen.getByText(/1 to 10 of 14 consulates/)).toBeInTheDocument();
  });

  it("sorts by every immigrant visa on a press", () => {
    render(<NewestMonthByPost posts={POSTS} byMonth={BY_MONTH} />);
    fireEvent.click(screen.getByRole("button", { name: /All immigrant visas/ }));
    expect(firstNames()).toEqual(["A", "B"]);
  });

  it("draws nothing when the months couldn't be read", () => {
    const { container } = render(<NewestMonthByPost posts={POSTS} byMonth={null} />);
    expect(container).toBeEmptyDOMElement();
  });
});
