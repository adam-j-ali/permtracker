import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { getFunctionName } from "convex/server";

const add = vi.fn();
const answer = vi.hoisted(() => ({ current: undefined as unknown }));
vi.mock("convex/react", () => ({
  useConvex: () => ({ query: async () => null }),
  // Which switched roads are offered (myRoad.openRoads): not yet answered, so none is.
  useQuery: (q: never) => (getFunctionName(q) === "receiptPaste:room" ? answer.current : undefined),
 useMutation: () => add }));

import { AddToMyRoad } from "../AddToMyRoad";

// Our records and DOL's record are read over the network (src/lib/myCase/fillFromDol.ts): none here, at once.
vi.stubGlobal("fetch", async () => ({ ok: false, json: async () => ({}) }));


describe("adding a number to your road", () => {
  it("offers someone waiting on their own case the box for several receipts, once it's open", () => {
    const { rerender } = render(<AddToMyRoad />);
    expect(screen.queryByText("Follow many receipts by email")).toBeNull();
    answer.current = { email: "owner@example.com", verified: true, left: 100 };
    rerender(<AddToMyRoad className="again" />);
    expect(screen.getByText("Follow many receipts by email")).toBeInTheDocument();
    answer.current = undefined;
  });

  it("asks a receipt's form once, then adds it and says so", async () => {
    add.mockResolvedValueOnce({ ok: false, needs: "form", message: "Which form is this receipt for?" });
    add.mockResolvedValueOnce({ ok: true, message: "Added your I-485 receipt to your road." });
    render(<AddToMyRoad />);
    fireEvent.change(screen.getByLabelText("Case or receipt number"), { target: { value: "IOE0000000000" } });
    fireEvent.click(screen.getByRole("button", { name: "Add to my road" }));
    const pick = await screen.findByRole("radio", { name: /the green card application/ });
    fireEvent.click(pick);
    fireEvent.click(screen.getByRole("button", { name: "Add to my road" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Added your I-485 receipt to your road."));
    expect(add).toHaveBeenLastCalledWith({ number: "IOE0000000000", form: "I-485" });
  });

  it("asks which green card case a shared step is for, then adds it to the one picked", async () => {
    add.mockResolvedValueOnce({
      ok: false,
      needs: "case",
      message: "You have more than one green card case. Which one is this receipt for?",
      choices: [
        { caseId: "family1", label: "Green card through family (IOE0000000046)" },
        { caseId: "job1", label: "Green card through a job (IOE0000000047)" },
      ],
    });
    add.mockResolvedValueOnce({ ok: true, message: "Added your I-485 receipt to your road.", caseId: "job1" });
    render(<AddToMyRoad />);
    fireEvent.change(screen.getByLabelText("Case or receipt number"), { target: { value: "IOE0000000048" } });
    fireEvent.click(screen.getByRole("button", { name: "Add to my road" }));
    const pick = await screen.findByRole("radio", { name: /through a job/ });
    expect(screen.getByRole("status")).toHaveTextContent("Which one is this receipt for?");
    fireEvent.click(pick);
    fireEvent.click(screen.getByRole("button", { name: "Add to my road" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Added your I-485 receipt"));
    expect(add).toHaveBeenLastCalledWith({ number: "IOE0000000048", caseId: "job1" });
  });

  it("says plainly what it couldn't add", async () => {
    add.mockResolvedValueOnce({ ok: false, message: "That's an employer's filing (an LCA or an H-2 case), not a step of your green card." });
    render(<AddToMyRoad />);
    fireEvent.change(screen.getByLabelText("Case or receipt number"), { target: { value: "I-200-26045-123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Add to my road" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("employer's filing"));
  });
});
