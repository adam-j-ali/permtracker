import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { getFunctionName } from "convex/server";

/**
 * "No number? Start from your dates" once the person's road is under way: it asks whose dates they are, and makes the
 * case it's told (a new one of their own, or a spouse's or child's linked to the road), never opening the first case
 * again without asking. An empty road still opens at once, for its own dates.
 */
const calls = vi.hoisted(() => ({
  start: vi.fn(async (_args: Record<string, unknown>) => ({ caseId: "new1" })),
  cases: { current: [] as Record<string, unknown>[] },
}));
vi.mock("convex/react", () => ({
  useConvex: () => ({ query: async () => null }),
  useQuery: (ref: Parameters<typeof getFunctionName>[0]) => (getFunctionName(ref) === "cases:list" ? calls.cases.current : undefined),
  useMutation: (ref: Parameters<typeof getFunctionName>[0]) => (getFunctionName(ref) === "myRoad:start" ? calls.start : vi.fn()),
}));
vi.mock("@/lib/analytics", () => ({ analytics: { capture: vi.fn() } }));
vi.stubGlobal("fetch", async () => ({ ok: false, json: async () => ({}) }));

const { RoadNumberForm } = await import("../RoadNumberForm");

const ROAD = { _id: "road1", _creationTime: 1, ownRoad: true, i140ReceiptNumber: "IOE0000000000" };

beforeEach(() => {
  calls.start.mockClear();
  calls.cases.current = [];
});

describe("starting from your dates with a case already saved", () => {
  it("asks whose dates they are first, and starts a spouse's case linked to the road", async () => {
    calls.cases.current = [ROAD];
    const onStarted = vi.fn();
    render(<RoadNumberForm onStarted={onStarted} />);
    fireEvent.click(screen.getByRole("button", { name: "Start from your dates" }));
    expect(calls.start).not.toHaveBeenCalled();
    expect(screen.getByRole("group", { name: "You already have a case. Whose dates are these?" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "The case I already have" })).toHaveAttribute("href", "/cases/road1");

    fireEvent.click(screen.getByRole("button", { name: "My spouse’s case" }));
    // Through a job, a spouse can be on the same petition: asked, never assumed.
    expect(calls.start).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "A case of their own" }));
    await waitFor(() => expect(calls.start).toHaveBeenCalledWith({ whose: "spouse", derivative: false, mainCaseId: "road1" }));
    expect(onStarted).toHaveBeenCalledWith("new1");
  });

  it("starts a child's case on the person's own petition when that's the answer", async () => {
    calls.cases.current = [ROAD];
    render(<RoadNumberForm onStarted={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Start from your dates" }));
    fireEvent.click(screen.getByRole("button", { name: "My child’s case" }));
    fireEvent.click(screen.getByRole("button", { name: "On my case" }));
    await waitFor(() => expect(calls.start).toHaveBeenCalledWith({ whose: "child", derivative: true, mainCaseId: "road1" }));
  });

  it("makes a new case of the person's own when that's the answer", async () => {
    calls.cases.current = [ROAD];
    render(<RoadNumberForm onStarted={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Start from your dates" }));
    fireEvent.click(screen.getByRole("button", { name: "A new case of my own" }));
    await waitFor(() => expect(calls.start).toHaveBeenCalledWith({ whose: "own" }));
  });

  it("opens an empty road at once, as before", async () => {
    calls.cases.current = [{ _id: "road1", _creationTime: 1, ownRoad: true, caseBasis: "family" }];
    render(<RoadNumberForm onStarted={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Start from your dates" }));
    await waitFor(() => expect(calls.start).toHaveBeenCalledWith({}));
    expect(screen.queryByRole("group", { name: /Whose dates are these/ })).toBeNull();
  });
});
