import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

/** Admin > Consulate reports: removing a report keeps the keyboard where the list is. */

const after = vi.hoisted(() => ({ run: null as null | (() => void) }));
vi.mock("convex/react", () => ({
  useMutation: () =>
    vi.fn(async () => {
      await Promise.resolve();
      after.run?.();
    }),
}));

import { ConsularReportsPanel, type ConsularReportsData } from "../ConsularReportsPanel";

const report = (id: string, post: string) =>
  ({
    id,
    post,
    category: "h1b",
    outcome: "issued",
    hidden: false,
    createdAt: 1,
    updatedAt: 1,
  }) as unknown as ConsularReportsData[number];

describe("ConsularReportsPanel", () => {
  it("moves focus to the next report's Delete after a removal, and to the heading when none is left", async () => {
    const two = [report("r1", "Hyderabad"), report("r2", "Chennai")];
    const { rerender } = render(<ConsularReportsPanel data={two} />);
    const remove = async (rest: ConsularReportsData) => {
      after.run = () => rerender(<ConsularReportsPanel data={rest} />);
      const button = screen.getAllByRole("button", { name: "Delete" })[0]!;
      button.focus();
      fireEvent.click(button);
      // The second press removes it.
      fireEvent.click(screen.getByRole("button", { name: "Delete for good" }));
    };
    const second = screen.getAllByRole("button", { name: "Delete" })[1]!;
    await remove([two[1]!]);
    await waitFor(() => expect(document.activeElement).toBe(second));
    await remove([]);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Consulate reports" })));
  });
});
