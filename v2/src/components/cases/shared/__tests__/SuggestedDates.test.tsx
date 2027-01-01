/** The two parts of a suggested date: the client's form and its answers, and the firm's two buttons with a refusal's reason. */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ConvexError } from "convex/values";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Id } from "@convex/_generated/dataModel";

const state = vi.hoisted(() => ({ client: null as unknown, firm: [] as unknown, suggest: vi.fn(), takeBack: vi.fn(), answer: vi.fn(), success: vi.fn(), error: vi.fn() }));
vi.mock("convex/react", () => ({
  useQuery_experimental: ({ query }: { query: string }) => {
    const data = query === "forClient" ? state.client : state.firm;
    return data instanceof Error ? { status: "error", error: data } : data === undefined ? { status: "pending" } : { status: "success", data };
  },
  useMutation: (ref: "suggest" | "takeBack" | "answer") => state[ref],
}));
vi.mock("@convex/_generated/api", () => ({ api: { suggestedDates: { forClient: "forClient", forFirm: "forFirm", suggest: "suggest", takeBack: "takeBack", answer: "answer" } } }));
vi.mock("@/lib/toast", () => ({ toast: { success: state.success, error: state.error } }));

const { SuggestADate, DatesYourClientSuggested } = await import("../SuggestedDates");
const linkId = "l1" as Id<"clientCaseLinks">;
const client = () => render(<SuggestADate linkId={linkId} sharedBy="Jordan Lee" />);
const firm = () => render(<DatesYourClientSuggested caseId={"c1" as Id<"cases">} />);

beforeEach(() => {
  for (const f of [state.suggest, state.takeBack, state.answer, state.success, state.error]) f.mockReset();
  state.client = { missing: ["i485BiometricsDate", "cardReceivedDate"], mine: [] };
  state.firm = [{ linkId, email: "client@example.com", dates: [{ field: "i485BiometricsDate", date: "2026-09-14" }] }];
});

describe("the client's part", () => {
  it("isn't drawn while it's off, with nothing missing, or when the read fails", () => {
    for (const nothing of [null, undefined, new Error("Could not find public function"), { missing: [], mine: [] }]) {
      state.client = nothing;
      expect(client().container).toBeEmptyDOMElement();
    }
  });

  it("asks for both boxes, sends the step and the date, and says what the server refused", async () => {
    client();
    fireEvent.click(screen.getByRole("button", { name: "Suggest a date" }));
    fireEvent.click(screen.getByRole("button", { name: "Send the date" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Pick the step first.");
    fireEvent.change(screen.getByLabelText("Step"), { target: { value: "i485BiometricsDate" } });
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2026-09-14" } });
    state.suggest.mockResolvedValueOnce({ ok: false, message: "Check the year." }).mockResolvedValueOnce({ ok: true });
    fireEvent.click(screen.getByRole("button", { name: "Send the date" }));
    expect(await screen.findByText("Check the year.")).toHaveAttribute("role", "alert");
    fireEvent.click(screen.getByRole("button", { name: "Send the date" }));
    await waitFor(() => expect(state.success).toHaveBeenCalledWith("Sent to Jordan Lee."));
    expect(state.suggest).toHaveBeenLastCalledWith({ linkId, field: "i485BiometricsDate", date: "2026-09-14" });
    expect(screen.queryByLabelText("Step")).toBeNull();
    // The form is gone, so the keyboard's place moves to the part's heading.
    expect(screen.getByRole("heading")).toHaveFocus();
  });

  it("says where each one stands, and takes one back", () => {
    state.client = { missing: ["cardReceivedDate"], mine: [{ field: "i485BiometricsDate", date: "2026-09-14", refused: false }, { field: "cardReceivedDate", date: "2026-12-01", refused: true }] };
    client();
    expect(screen.getByText("Waiting for Jordan Lee.")).toBeInTheDocument();
    expect(screen.getByText(/Jordan Lee didn't add this date/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Take the date back: I-485 fingerprints/ }));
    expect(state.takeBack).toHaveBeenCalledWith({ linkId, field: "i485BiometricsDate" });
  });
});

describe("the firm's part", () => {
  it("isn't drawn with nothing waiting, or when the read fails", () => {
    for (const nothing of [[], undefined, new Error("Could not find public function")]) {
      state.firm = nothing;
      expect(firm().container).toBeEmptyDOMElement();
    }
  });

  it("answers with the date on the screen, and marks the client's address for the privacy mask", async () => {
    state.answer.mockResolvedValue({ ok: true });
    firm();
    expect(screen.getByText("client@example.com")).toHaveAttribute("data-private");
    fireEvent.click(screen.getByRole("button", { name: /^Don't add this date/ }));
    await waitFor(() => expect(state.success).toHaveBeenCalledWith("Not added. Your client sees that."));
    fireEvent.click(screen.getByRole("button", { name: /^Add this date/ }));
    await waitFor(() => expect(state.answer).toHaveBeenLastCalledWith({ linkId, field: "i485BiometricsDate", date: "2026-09-14", add: true }));
  });

  it("says why the case's rules refused it, in plain words", async () => {
    state.answer.mockRejectedValue(new ConvexError("Validation failed: [V-GC-02] i485_receipt_date: I-485 receipt date must be on or after the filing date"));
    firm();
    fireEvent.click(screen.getByRole("button", { name: /^Add this date/ }));
    const said = await screen.findByRole("alert");
    expect(said).toHaveTextContent("I-485 receipt date must be on or after the filing date.");
    expect(said).not.toHaveTextContent("V-GC-02");
  });
});
