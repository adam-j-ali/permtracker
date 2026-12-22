// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PERM_WAITING } from "../samples";
import { YourGreenCard } from "../YourGreenCard";

/** The gap's chart opens on the last 24 bulletins, however many the line holds, and reads only the span picked. */
describe("the gap's time shown", () => {
  // Thirty-six bulletins, the cutoff a month further on in each: the oldest is January 2024.
  const history = Array.from({ length: 36 }, (_, i) => ({
    month: `${2024 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`,
    cell: `01${["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"][i % 12]}${10 + Math.floor(i / 12)}`,
  }));
  const data = {
    ...PERM_WAITING,
    places: PERM_WAITING.places.map((p) => (p.bulletin ? { ...p, bulletin: { ...p.bulletin, history } } : p)),
  };

  it("says where the cutoff moved from over the span picked", () => {
    render(<YourGreenCard data={data} />);
    const since = (month: string) => screen.getByText((_, el) => el?.tagName === "P" && (el.textContent ?? "").startsWith("The cutoff moved") && (el.textContent ?? "").includes(month));
    expect(since("since January 2025")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Time shown"), { target: { value: "12" } });
    expect(since("since January 2026")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Time shown"), { target: { value: "all" } });
    expect(since("since January 2024")).toBeInTheDocument();
  });
});
