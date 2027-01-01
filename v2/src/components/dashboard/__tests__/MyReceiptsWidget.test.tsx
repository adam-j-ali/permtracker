import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

import MyReceiptsWidget from "../MyReceiptsWidget";

const useQuery = vi.fn();
const room = { value: null as unknown };
const answer = (...a: unknown[]) => (a[0] === "receiptPaste:room" ? room.value : useQuery.call(null, ...a));
vi.mock("convex/react", () => ({
  useConvex: () => ({ query: async () => null }),

  useQuery: (...a: unknown[]) => answer(...a),
  useMutation: () => vi.fn(),
}));
vi.mock("@convex/_generated/api", () => ({
  api: { caseReceipts: { mine: "caseReceipts:mine", watch: "caseReceipts:watch", stop: "caseReceipts:stop" }, receiptPaste: { room: "receiptPaste:room", add: "receiptPaste:add" } },
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const off = { state: "off", status: null, group: null, checkedAt: null, changedAt: null, notFound: false };
const LIST = {
  verified: true,
  canWatch: true,
  email: "owner@example.com",
  followed: [],
  receipts: [
    { caseId: "case1", caseLabel: "Acme", field: "i485ReceiptNumber", form: "I-485", receipt: "IOE0000000001", watch: off },
    { caseId: "case2", caseLabel: "Beta", field: "i140ReceiptNumber", form: "I-140", receipt: "LIN5590000001", watch: { ...off, state: "on" } },
  ],
};
const MIX = {
  total: 60,
  groups: [
    { key: "approved", label: "Approved", fill: "bg-chart-green", n: 30, share: 0.5, parts: [] },
    { key: "waiting", label: "Waiting", fill: "bg-chart-yellow", n: 30, share: 0.5, parts: [] },
  ],
  waiting: [],
};
const FIGURES = {
  ok: true,
  unreadable: [],
  figures: {
    IOE0000000001: {
      receipt: "IOE0000000001",
      form: "I-485",
      seen: { form: "I-485", grp: "waiting", status: "Case Is Being Actively Reviewed By USCIS", checked_on: "2026-11-28", since_on: "2026-11-01" },
      block: { block: "IOE00000", asOf: "2026-11-29", every: false, form: "I-485", mix: MIX, line: "" },
      reached: null,
    },
    LIN5590000001: { receipt: "LIN5590000001", form: "I-140", seen: null, block: null, reached: null },
  },
};

const fetchMock = vi.fn();
beforeEach(() => {
  useQuery.mockReset().mockReturnValue(LIST);
  fetchMock.mockReset().mockImplementation(async () => new Response(JSON.stringify(FIGURES), { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  room.value = null;
  vi.unstubAllGlobals();
});

describe("MyReceiptsWidget", () => {
  it("shows an account with no receipts nothing, until the paste box is open", () => {
    useQuery.mockReturnValue({ ...LIST, receipts: [] });
    const { container, rerender } = render(<MyReceiptsWidget />);
    expect(container).toBeEmptyDOMElement();
    room.value = { email: "owner@example.com", verified: true, left: 100 };
    rerender(<MyReceiptsWidget />);
    expect(screen.getByText("Follow many receipts by email")).toBeInTheDocument();
  });

  it("counts the days on a receipt from its filing day once its status is read", async () => {
    vi.setSystemTime(new Date("2026-12-22T17:00:00Z"));
    const days = { filed: "2026-05-22", received: null, approved: null, denied: null };
    useQuery.mockReturnValue({ ...LIST, receipts: [{ ...LIST.receipts[0]!, days }] });
    render(<MyReceiptsWidget />);
    expect(await screen.findByText("days since filing")).toBeInTheDocument();
    expect(screen.getByText("214")).toBeInTheDocument();
    expect(screen.getByText("Counted from May 22, 2026")).toBeInTheDocument();
    vi.useRealTimers();
  });

  it("shows nothing while it loads or for an account with no receipt", () => {
    useQuery.mockReturnValue(undefined);
    const { container, rerender } = render(<MyReceiptsWidget />);
    expect(container).toBeEmptyDOMElement();
    useQuery.mockReturnValue({ ...LIST, receipts: [], followed: [] });
    rerender(<MyReceiptsWidget />);
    expect(container).toBeEmptyDOMElement();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("lists the receipts the address follows by email that no case holds, each with its status and page", () => {
    useQuery.mockReturnValue({
      ...LIST,
      receipts: [],
      followed: [
        { receipt: "LIN5590000009", watch: { state: "on", status: "Case Was Approved", group: "approved", checkedAt: 1, changedAt: 1, notFound: false } },
        { receipt: "LIN5590000008", watch: { state: "pending", status: null, group: null, checkedAt: null, changedAt: null, notFound: false } },
      ],
    });
    render(<MyReceiptsWidget />);
    expect(screen.getByRole("heading", { name: "Followed by email" })).toBeDefined();
    expect(screen.getByRole("link", { name: "LIN5590000009" }).getAttribute("href")).toBe("/uscis-case-status?receipt=LIN5590000009");
    expect(screen.getByText("Waiting for the email's confirm link")).toBeDefined();
  });

  it("lists every receipt on every case with its status, block share and alert", async () => {
    render(<MyReceiptsWidget />);
    expect(screen.getByRole("heading", { name: "Your receipts 2" })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/my-receipts", expect.anything());
    expect(await screen.findByText("Case Is Being Actively Reviewed By USCIS, checked November 28, 2026")).toBeInTheDocument();
    expect(screen.getByText("Waiting")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "50% of the I-485s received the same days are approved" })).toHaveAttribute("href", "/uscis-receipt-blocks/IOE00000#form=I-485");
    // The alert's checker holds this one and hasn't read it: the next check, and the lookup to ask now.
    expect(screen.getByText("We’ll read this receipt soon.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Check now" })).toHaveAttribute("href", "/uscis-case-status?receipt=LIN5590000001");
    // Each row opens its case's green card tab.
    expect(screen.getByRole("link", { name: "Acme" })).toHaveAttribute("href", "/cases/case1?tab=greenCard");
    // Off offers the alert; on offers the stop.
    expect(screen.getByRole("button", { name: /Email me changes to the I-485, green card receipt IOE0000000001/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Stop the email alert for the I-140, worker petition receipt LIN5590000001/ })).toBeInTheDocument();
  });

  it("opens each receipt's road: every status it held, in order", async () => {
    const withRoad = {
      ...FIGURES,
      roads: {
        IOE0000000001: {
          source: "history",
          visits: [
            { status: "Case Was Received", grp: "waiting", firstSeen: "2026-11-02", lastSeen: "2026-11-20", uscOn: "2026-11-02" },
            { status: "Case Is Being Actively Reviewed By USCIS", grp: "waiting", firstSeen: "2026-11-21", lastSeen: "2026-11-28", uscOn: null },
          ],
        },
      },
      steps: null,
    };
    fetchMock.mockImplementation(async () => new Response(JSON.stringify(withRoad), { status: 200 }));
    render(<MyReceiptsWidget />);
    const summary = await screen.findByText(/Receipt timeline: 2 statuses since November 2, 2026/);
    expect(summary.closest("details")).not.toHaveAttribute("open");
    expect(screen.getByText("Case Was Received")).toBeInTheDocument();
    // A receipt the sample never saw has no road to open.
    expect(screen.getAllByText(/Receipt timeline: /)).toHaveLength(1);
  });

  it("says how far USCIS has got for each receipt's form", async () => {
    const reached = {
      form: "I-485",
      name: "green card",
      asOf: "2026-12-07",
      reached: { month: "2026-03", counted: 51005, decided: 0.52, low: 0.51, high: 0.53 },
      next: { month: "2026-04", counted: 48000, decided: 0.36, low: 0.35, high: 0.37 },
      blocks: null,
    };
    const withReached = { ...FIGURES, figures: { ...FIGURES.figures, IOE0000000001: { ...FIGURES.figures.IOE0000000001, reached } } };
    fetchMock.mockImplementation(async () => new Response(JSON.stringify(withReached), { status: 200 }));
    render(<MyReceiptsWidget />);
    expect(await screen.findByText((_, el) => el?.tagName === "P" && el.textContent === "USCIS has decided at least half the I-485s filed through March 2026 (52%).")).toBeInTheDocument();
  });

  it("says premium cases are in the month's share for a form that sells premium, so a regular case isn't read as behind", async () => {
    const reached = {
      form: "I-140",
      name: "I-140",
      asOf: "2026-12-08",
      reached: { month: "2026-08", counted: 22823, decided: 0.5, low: 0.5, high: 0.5, approved: 0.46, approved_low: 0.46, approved_high: 0.46, closed: 0.04, waiting: 0.5, full: true },
      next: null,
      blocks: null,
    };
    const withReached = { ...FIGURES, figures: { ...FIGURES.figures, IOE0000000001: { ...FIGURES.figures.IOE0000000001, form: "I-140", reached } } };
    fetchMock.mockImplementation(async () => new Response(JSON.stringify(withReached), { status: 200 }));
    render(<MyReceiptsWidget />);
    expect(await screen.findByText((_, el) => el?.tagName === "P" && el.textContent === "USCIS has decided at least half the I-140s filed through August 2026 (50%, premium cases included).")).toBeInTheDocument();
  });
});
