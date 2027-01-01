/**
 * "Is this the case you're waiting on?" on the waiting side's home: asked about one unmarked case as itself, several
 * listed to pick from, never once a case is the road, and an answer is saved only by the person's tap.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const state: { profile: unknown } = { profile: null };
const choose = vi.fn(async () => ({ ok: true, message: "Saved as your road." }));
const answer = vi.fn(async () => ({ ok: true, message: "We'll ask again next week." }));
vi.mock("convex/react", async () => {
  const { getFunctionName } = await import("convex/server");
  return {
    useQuery: () => state.profile,
    useMutation: (m: Parameters<typeof getFunctionName>[0]) => (getFunctionName(m) === "myRoad:chooseRoad" ? choose : answer),
  };
});

const { RoadAsk } = await import("../RoadAsk");

const A = { _id: "a", _creationTime: 1, caseType: "green-card", employerName: "Acme Corp", caseNumber: "G-100-26212-140019" };
const B = { _id: "b", _creationTime: 2, caseType: "green-card", employerName: "Globex", i140ReceiptNumber: "IOE0000000001" };

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  state.profile = null;
});

describe("asking which case is the person's own", () => {
  it("asks about one unmarked case as itself and saves a yes", async () => {
    // Arrange
    const user = userEvent.setup();
    render(<RoadAsk cases={[A]} />);
    // Act
    await user.click(screen.getByRole("button", { name: "Yes, this is mine" }));
    // Assert
    expect(screen.getByRole("heading", { name: "Is this the case you're waiting on?" })).toBeInTheDocument();
    expect(choose).toHaveBeenCalledWith({ caseId: "a" });
  });

  it("lists several to pick from, oldest first, and saves the one tapped", async () => {
    const user = userEvent.setup();
    render(<RoadAsk cases={[B, A]} />);
    const rows = screen.getAllByRole("listitem");
    expect(rows[0]).toHaveTextContent("Acme Corp");
    await user.click(screen.getAllByRole("button", { name: "This one" })[1]!);
    expect(choose).toHaveBeenCalledWith({ caseId: "b" });
  });

  it("marks the employer and number for the screen-sharing mask", () => {
    render(<RoadAsk cases={[A]} />);
    const marked = [...document.querySelectorAll("[data-private]")].map((el) => el.textContent);
    expect(marked).toEqual(["Acme Corp", "G-100-26212-140019"]);
  });

  it("saves Not now and None of these without choosing a case", async () => {
    const user = userEvent.setup();
    render(<RoadAsk cases={[A, B]} />);
    await user.click(screen.getByRole("button", { name: "Not now" }));
    expect(answer).toHaveBeenCalledWith({ answer: "later" });
    await user.click(screen.getByRole("button", { name: "None of these" }));
    expect(answer).toHaveBeenCalledWith({ answer: "none" });
    expect(choose).not.toHaveBeenCalled();
  });

  it("asks nothing once a case is the road, or after the person answered", () => {
    const { container, rerender } = render(<RoadAsk cases={[A, { ...B, ownRoad: true as const }]} />);
    expect(container).toBeEmptyDOMElement();
    state.profile = { roadAsk: { answer: "none", at: 0 } };
    rerender(<RoadAsk cases={[A]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("says why a choice was refused", async () => {
    choose.mockResolvedValueOnce({ ok: false, message: "Another case is already your road. Open that case from Your journey." });
    const user = userEvent.setup();
    render(<RoadAsk cases={[A]} />);
    await user.click(screen.getByRole("button", { name: "Yes, this is mine" }));
    expect(await screen.findByText("Another case is already your road. Open that case from Your journey.")).toBeInTheDocument();
  });
});
