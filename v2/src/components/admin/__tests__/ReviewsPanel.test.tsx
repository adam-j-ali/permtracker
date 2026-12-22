import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => [] as unknown[]);
// What the list does once a mutation lands (Convex delivers the new one before the promise resolves).
const after = vi.hoisted(() => ({ run: null as null | (() => void) }));
vi.mock("convex/react", () => ({
  useMutation: () =>
    vi.fn(async (args: unknown) => {
      calls.push(args);
      await Promise.resolve();
      after.run?.();
    }),
}));

import { ReviewsPanel, type ReviewsData } from "../ReviewsPanel";

/**
 * Admin > Reviews: everything waiting first, where each came from, and a filter for what's posted and what was
 * declined (owner, Oct 31 2026: an alert rating sat unseen and there was no way to tell posted from not).
 */

type Row = ReviewsData["waiting"][number];
const AT = Date.UTC(2026, 9, 28, 13, 59);

const row = (over: Partial<Row>): Row => ({
  _id: "x" as Row["_id"],
  rating: 5,
  text: "",
  name: "Case alert reader",
  status: "pending",
  source: "alert",
  insider: false,
  watchesCase: true,
  quick: false,
  viaLink: false,
  scrubbed: false,
  createdAt: AT,
  ...over,
});

const data: ReviewsData = {
  waiting: [row({ _id: "w1" as Row["_id"], rater: { email: "reader@example.com", caseNumber: "G-100-26029-601942" } })],
  decided: [
    row({ _id: "p1" as Row["_id"], status: "approved", source: "site", name: "Pat", text: "Helpful.", rating: 4, reviewedAt: AT }),
    row({ _id: "d1" as Row["_id"], status: "declined", source: "site", name: "Spam Bot", text: "Buy now", rating: 1, declineReason: "spam", reviewedAt: AT }),
  ],
};

describe("ReviewsPanel", () => {
  it("keeps focus in the list after an approval: the next row's Approve, and the heading when none is left", async () => {
    const two = [row({ _id: "w1" as Row["_id"] }), row({ _id: "w2" as Row["_id"], name: "Second" })];
    const { rerender } = render(<ReviewsPanel data={{ waiting: two, decided: [] }} />);
    const approve = () => screen.getAllByRole("button", { name: "Approve and show" });
    const second = approve()[1]!;
    after.run = () => rerender(<ReviewsPanel data={{ waiting: [two[1]!], decided: [] }} />);
    approve()[0]!.focus();
    fireEvent.click(approve()[0]!);
    await waitFor(() => expect(document.activeElement).toBe(second));
    after.run = () => rerender(<ReviewsPanel data={{ waiting: [], decided: [] }} />);
    fireEvent.click(second);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Nothing waiting" })));
    after.run = null;
  });

  it("puts what waits first and says an alert rating came from the email", () => {
    render(<ReviewsPanel data={data} />);
    const waiting = screen.getByRole("heading", { name: "Waiting for you: 1" }).closest("section")!;
    expect(within(waiting).getByText("Case alert reader, 5 of 5")).toBeTruthy();
    expect(within(waiting).getByText(/tapped in a case's alert email/)).toBeTruthy();
    expect(within(waiting).getByText("reader@example.com, watching G-100-26029-601942 (only you see this)")).toBeTruthy();
  });

  it("filters to what's posted and to what was kept off, with counts on each choice", () => {
    render(<ReviewsPanel data={data} />);
    const posted = screen.getByRole("button", { name: "Posted (1)" });
    fireEvent.click(posted);
    expect(posted.getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByRole("heading", { name: /Waiting for you/ })).toBeNull();
    expect(screen.getByText("Pat, 4 of 5")).toBeTruthy();
    expect(screen.queryByText("Spam Bot, 1 of 5")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Declined or kept off (1)" }));
    expect(screen.getByText("Spam Bot, 1 of 5")).toBeTruthy();
    expect(screen.queryByText("Pat, 4 of 5")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Waiting (1)" }));
    expect(screen.getByText("Case alert reader, 5 of 5")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Decided" })).toBeNull();
  });

  it("offers duplicate, asks for words with other, and lets a declined review's reason change", async () => {
    calls.length = 0;
    render(<ReviewsPanel data={data} />);
    const waiting = screen.getByRole("heading", { name: "Waiting for you: 1" }).closest("section")!;
    fireEvent.click(within(waiting).getByRole("button", { name: "Decline" }));
    expect(within(waiting).getByRole("button", { name: "Duplicate (same person)" })).toBeTruthy();
    fireEvent.click(within(waiting).getByRole("button", { name: "Other (say why)" }));
    const box = within(waiting).getByLabelText("In your words");
    fireEvent.click(within(waiting).getByRole("button", { name: "Save" }));
    expect(within(waiting).getByRole("alert").textContent).toBe("Say why in a few words.");
    expect(calls).toHaveLength(0);
    fireEvent.change(box, { target: { value: "Same person as a written review." } });
    fireEvent.click(within(waiting).getByRole("button", { name: "Save" }));
    await vi.waitFor(() => expect(calls).toEqual([{ id: "w1", reason: "other", note: "Same person as a written review." }]));

    const declined = screen.getByText("Spam Bot, 1 of 5").closest("li")!;
    fireEvent.click(within(declined).getByRole("button", { name: "Change the reason" }));
    fireEvent.click(within(declined).getByRole("button", { name: "Duplicate (same person)" }));
    await vi.waitFor(() => expect(calls[1]).toEqual({ id: "d1", reason: "duplicate" }));
  });
});
