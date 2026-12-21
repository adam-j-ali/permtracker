import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PriorityDateCohorts } from "../PriorityDateCohorts";

const STEPS = [
  { id: "filed", label: "I-485 filed" },
  { id: "ead", label: "Work permit" },
  { id: "ap", label: "Travel document" },
  { id: "interview", label: "Interview" },
  { id: "gc", label: "Green card" },
];
const fig = (id: string, n: number, over: Record<string, unknown> = {}) => ({ id, n, median: null, p25: null, p75: null, medianMonth: null, ...over });
const INDEX = {
  today: "2026-11-29",
  floor: 5,
  steps: STEPS,
  lines: [
    { category: "EB-2", country: "India", months: ["2024-12", "2024-11"] },
    { category: "EB-3", country: "Rest of world", months: ["2023-04"] },
  ],
};
const COHORT = {
  category: "EB-2",
  country: "India",
  month: "2024-11",
  people: 12,
  steps: [fig("filed", 10, { medianMonth: "2026-03" }), fig("ead", 7, { median: 98 }), fig("ap", 3), fig("interview", 0), fig("gc", 0)],
  newest: [{ month: "2026-11", step: "ead", count: 2 }],
};

const fetchMock = vi.fn(async (url: string) => {
  const body = url.includes("?") ? { ok: true, today: "2026-11-29", floor: 5, steps: STEPS, cohort: url.includes("2024-11") ? COHORT : null } : { ok: true, index: INDEX };
  return { ok: true, json: async () => body } as Response;
});

describe("people with your priority date", () => {
  beforeEach(() => {
    window.localStorage.removeItem("pt-cohort-detail-skip");
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockClear();
    window.history.replaceState(null, "", "/green-card-timelines");
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("opens on the line the address names, with each step's count and its days from five people", async () => {
    window.history.replaceState(null, "", "/green-card-timelines?category=EB-2&country=India&month=2024-11");
    render(<PriorityDateCohorts />);
    expect(await screen.findByText(/12 people reported a case with a priority date in November 2024/)).toBeInTheDocument();
    // Each step's count shows at once; its days wait on sharing your dates or one tap on Skip, remembered after.
    expect(screen.getByText("Share your dates to see how long each step took")).toBeInTheDocument();
    expect(screen.queryByText((_, el) => el?.tagName === "P" && el.textContent === "Half within 98 days of filing the I-485")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Skip and show the days" }));
    expect(window.localStorage.getItem("pt-cohort-detail-skip")).toBe("1");
    expect(screen.queryByText("Share your dates to see how long each step took")).toBeNull();
    // The form name sits in a keep-whole span, so the line is matched on its whole text.
    expect(screen.getByText((_, el) => el?.tagName === "P" && el.textContent === "Half within 98 days of filing the I-485")).toBeInTheDocument();
    expect(screen.getByText("Half had filed by March 2026")).toBeInTheDocument();
    // Three people reached the travel document: their count shows, never a share or days.
    expect(screen.getByText("Count only, under 5 people")).toBeInTheDocument();
    expect(screen.getAllByText("None reported yet")).toHaveLength(2);
    expect(screen.getByText(/2 work permits/)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/priority-date-cohorts?category=EB-2&country=India&month=2024-11");
  });

  it("puts a pick into the address, so the view can be shared", async () => {
    render(<PriorityDateCohorts />);
    const category = await screen.findByLabelText("Category");
    await waitFor(() => expect(category).not.toBeDisabled());
    fireEvent.change(category, { target: { value: "EB-2" } });
    fireEvent.change(screen.getByLabelText("Country"), { target: { value: "India" } });
    const month = screen.getByLabelText("Priority date month");
    // Newest first, written as months.
    expect([...month.querySelectorAll("option")].map((o) => o.textContent)).toEqual(["Pick one", "December 2024", "November 2024"]);
    fireEvent.change(month, { target: { value: "2024-11" } });
    await screen.findByText(/12 people reported/);
    expect(window.location.search).toBe("?category=EB-2&country=India&month=2024-11");
    expect(window.location.hash).toBe("#your-date");
  });

  it("opens on a bulletin line's category and country, and drops a part the lists don't hold", async () => {
    window.history.replaceState(null, "", "/green-card-timelines?category=EB-2&country=India#your-date");
    const { unmount } = render(<PriorityDateCohorts />);
    await waitFor(() => expect(screen.getByLabelText("Country")).toHaveValue("India"));
    expect(screen.getByLabelText("Category")).toHaveValue("EB-2");
    expect(screen.getByLabelText("Priority date month")).toHaveValue("");
    unmount();
    window.history.replaceState(null, "", "/green-card-timelines?category=EB-4&country=India");
    render(<PriorityDateCohorts />);
    await waitFor(() => expect(screen.getByLabelText("Category")).not.toBeDisabled());
    expect(screen.getByLabelText("Category")).toHaveValue("");
  });

  it("says plainly when nobody shares the date", async () => {
    window.history.replaceState(null, "", "/green-card-timelines?category=EB-2&country=India&month=2024-12");
    render(<PriorityDateCohorts />);
    expect(await screen.findByText("Nobody has reported a case with this priority date yet.")).toBeInTheDocument();
  });
});
