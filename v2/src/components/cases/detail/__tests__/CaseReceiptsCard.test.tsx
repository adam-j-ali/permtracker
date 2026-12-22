import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { CaseReceiptsCard } from "../CaseReceiptsCard";

const useQuery = vi.fn();
const watch = vi.fn();
const stop = vi.fn();
vi.mock("convex/react", () => ({
  useConvex: () => ({ query: async () => null }),

  useQuery: (...a: unknown[]) => useQuery(...a),
  useMutation: (ref: unknown) => (String(ref).includes("stop") ? stop : watch),
}));
vi.mock("@convex/_generated/api", () => ({
  api: { caseReceipts: { forCase: "caseReceipts:forCase", watch: "caseReceipts:watch", stop: "caseReceipts:stop" } },
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const CASE_ID = "k577zsgc2hqkypgjp070hhnh458g4dyg";
const off = { state: "off", status: null, group: null, checkedAt: null, changedAt: null, notFound: false };

const LIST = {
  verified: true,
  canWatch: true,
  email: "owner@example.com",
  receipts: [
    { caseId: CASE_ID, caseLabel: "Acme", field: "i485ReceiptNumber", form: "I-485", receipt: "IOE0000000001", watch: off },
    {
      caseId: CASE_ID,
      caseLabel: "Acme",
      field: "eadReceiptNumber",
      form: "I-765",
      receipt: "IOE0000000002",
      watch: { ...off, state: "on" },
    },
    { caseId: CASE_ID, caseLabel: "Acme", field: "i140ReceiptNumber", form: "I-140", receipt: "LIN5590000001", watch: off },
  ],
};

const MIX = {
  total: 60,
  groups: [
    { key: "approved", label: "Approved", fill: "bg-chart-green", n: 40, share: 40 / 60, parts: [["Approved", 40]] },
    { key: "waiting", label: "Waiting", fill: "bg-chart-yellow", n: 20, share: 20 / 60, parts: [["Waiting", 20]] },
  ],
  waiting: [{ label: "Received", n: 20, share: 20 / 60 }],
};

const FIGURES = {
  ok: true,
  unreadable: [],
  figures: {
    IOE0000000001: {
      receipt: "IOE0000000001",
      form: "I-485",
      seen: { form: "I-485", grp: "approved", status: "Case Was Approved", checked_on: "2026-11-28", since_on: "2026-11-20" },
      block: { block: "IOE00000", asOf: "2026-11-29", every: true, blockCases: 115, form: "I-485", mix: MIX, line: "" },
      reached: {
        form: "I-485",
        name: "I-485, green card",
        asOf: "2026-11-29",
        reached: { month: "2026-03", counted: 200, decided: 0.62, low: 0.55, high: 0.68 },
        next: null,
        blocks: ["IOE09340", "IOE09341"],
      },
    },
    IOE0000000002: { receipt: "IOE0000000002", form: "I-765", seen: null, block: null, reached: null },
    LIN5590000001: { receipt: "LIN5590000001", form: "I-140", seen: null, block: null, reached: null },
  },
};

const fetchMock = vi.fn();
beforeEach(() => {
  useQuery.mockReset().mockReturnValue(LIST);
  watch.mockReset().mockResolvedValue({ state: "on", message: "On." });
  stop.mockReset().mockResolvedValue({ state: "off", message: "Off." });
  fetchMock.mockReset().mockImplementation(async () => new Response(JSON.stringify(FIGURES), { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const whole = (text: string) => screen.getAllByText((_, el) => el?.textContent === text)[0]!;

describe("CaseReceiptsCard", () => {
  it("shows nothing for a case with no receipt, and reads no figures", () => {
    useQuery.mockReturnValue({ ...LIST, receipts: [] });
    const { container } = render(<CaseReceiptsCard caseId={CASE_ID as never} />);
    expect(container).toBeEmptyDOMElement();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reads this case's figures only, and shows each receipt's status as a badge with USCIS's words and the days", async () => {
    render(<CaseReceiptsCard caseId={CASE_ID as never} />);
    expect(fetchMock).toHaveBeenCalledWith(`/api/my-receipts?case=${CASE_ID}`, expect.anything());
    expect(await screen.findByText("Case Was Approved")).toBeInTheDocument();
    expect(screen.getAllByText("Approved")[0]).toBeInTheDocument();
    expect(whole("Checked November 28, 2026 by our sample, showing this since November 20, 2026. What it means")).toBeInTheDocument();
    // Each number links to its own lookup.
    expect(screen.getByRole("link", { name: "IOE0000000001" })).toHaveAttribute("href", "/uscis-case-status?receipt=IOE0000000001");
  });

  it("says plainly when the sample hasn't checked a number, and how to add it", async () => {
    render(<CaseReceiptsCard caseId={CASE_ID as never} />);
    await screen.findByText("Case Was Approved");
    expect(screen.getAllByText(/Our sample hasn.t checked this number yet/).length).toBeGreaterThan(0);
  });

  it("says a watched receipt's alert checks it soon when nothing has read it yet", async () => {
    render(<CaseReceiptsCard caseId={CASE_ID as never} />);
    expect(await screen.findByText(/Your alert checks it within the hour/)).toBeInTheDocument();
  });

  it("says the status couldn't be read when the read fails, never that it wasn't checked", async () => {
    fetchMock.mockImplementation(async () => new Response("{}", { status: 500 }));
    render(<CaseReceiptsCard caseId={CASE_ID as never} />);
    await waitFor(() => expect(screen.getAllByText(/couldn.t be read just now/).length).toBeGreaterThan(0));
    expect(screen.queryByText(/Our sample hasn.t checked/)).toBeNull();
  });

  it("turns a receipt's alert on in one click, and stops a watched one", async () => {
    render(<CaseReceiptsCard caseId={CASE_ID as never} />);
    fireEvent.click(screen.getByRole("button", { name: "Email me when USCIS changes the I-485, green card receipt IOE0000000001" }));
    await waitFor(() => expect(watch).toHaveBeenCalledWith({ caseId: CASE_ID, field: "i485ReceiptNumber" }));
    fireEvent.click(screen.getByRole("button", { name: "Stop the email alert for the I-765, work permit receipt IOE0000000002" }));
    await waitFor(() => expect(stop).toHaveBeenCalledWith({ receipt: "IOE0000000002" }));
  });

  it("shows the receipt's block as a bar and a sentence, its card a tap away, and the receipt month", async () => {
    render(<CaseReceiptsCard caseId={CASE_ID as never} />);
    await screen.findByText("Case Was Approved");
    expect(whole("Of the 60 I-485 cases in IOE00000, 67% are approved.")).toBeInTheDocument();
    expect(screen.getByText("The block’s full card")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Every case in IOE00000" })).toHaveAttribute("href", "/uscis-receipt-blocks/IOE00000#form=I-485");
    expect(screen.getByText("March 2026")).toBeInTheDocument();
  });

  it("offers each block's follow once, naming the case's forms in it", async () => {
    render(<CaseReceiptsCard caseId={CASE_ID as never} />);
    await screen.findByText("Case Was Approved");
    expect(screen.getAllByRole("heading", { name: "Follow IOE00000" })).toHaveLength(1);
    expect(whole("It holds your I-485 and I-765.")).toBeInTheDocument();
  });

  it("shows the case's own PERM and I-485 beside its I-140, and nothing without them", async () => {
    const neighbours = {
      caseNumber: "G-100-25001-000001",
      eta9089FilingDate: "2025-01-02",
      eta9089CertificationDate: "2026-06-01",
      i485ReceiptNumber: "IOE0000000001",
    };
    const { rerender } = render(<CaseReceiptsCard caseId={CASE_ID as never} neighbours={neighbours} />);
    await screen.findByText("Case Was Approved");
    const own = screen.getByText("On the same case").parentElement!;
    expect(own.closest("article")).toHaveAccessibleName(/LIN5590000001/);
    expect(own).toHaveTextContent("PERM Certified June 1, 2026 G-100-25001-000001");
    expect(own).toHaveTextContent("I-485 Approved IOE0000000001");
    rerender(<CaseReceiptsCard caseId={CASE_ID as never} neighbours={{}} />);
    expect(screen.queryByText("On the same case")).toBeNull();
  });
});
