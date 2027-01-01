import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const add = vi.fn();
vi.mock("convex/react", () => ({
  useConvex: () => ({ query: async () => null }),
  // Which switched roads are offered (myRoad.openRoads): not yet answered, so none is.
  useQuery: () => undefined,
 useMutation: () => add }));

const { capture } = vi.hoisted(() => ({ capture: vi.fn() }));
vi.mock("@/lib/analytics", () => ({ analytics: { capture } }));

import { PICKABLE_FORMS } from "@convex/lib/roadNumbers";
import { formsToOffer, RoadNumberForm } from "../RoadNumberForm";

// Our records and DOL's record are read over the network (src/lib/myCase/fillFromDol.ts): none here, at once.
vi.stubGlobal("fetch", async () => ({ ok: false, json: async () => ({}) }));


describe("the road's number box", () => {
  it("says what to type when it's empty, and never calls the server", async () => {
    render(<RoadNumberForm />);
    fireEvent.click(screen.getByRole("button", { name: "Add to my road" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Type a case or receipt number first."));
    expect(add).not.toHaveBeenCalled();
  });

  it("tells its page once a number is on the road", async () => {
    add.mockResolvedValueOnce({ ok: true, message: "Added your PERM case to your road." });
    const onAdded = vi.fn();
    render(<RoadNumberForm onAdded={onAdded} submitLabel="Add my case" />);
    fireEvent.change(screen.getByLabelText("Case or receipt number"), { target: { value: "G-100-26059-671463" } });
    fireEvent.click(screen.getByRole("button", { name: "Add my case" }));
    await waitFor(() => expect(onAdded).toHaveBeenCalledWith("Added your PERM case to your road."));
    expect(screen.getByLabelText("Case or receipt number")).toHaveValue("");
  });

  it("counts a number added to the road, with its kind and never the number", async () => {
    capture.mockClear();
    add.mockResolvedValueOnce({ ok: true, message: "Added your PERM case to your road." });
    render(<RoadNumberForm />);
    fireEvent.change(screen.getByLabelText("Case or receipt number"), { target: { value: "G-100-26059-671463" } });
    fireEvent.click(screen.getByRole("button", { name: "Add to my road" }));
    await waitFor(() => expect(capture).toHaveBeenCalledWith("road_number_added", { form: "dol", to_chosen_case: false }));
    expect(JSON.stringify(capture.mock.calls)).not.toContain("26059");
  });

  it("counts nothing when the number isn't added", async () => {
    capture.mockClear();
    add.mockResolvedValueOnce({ ok: false, message: "That isn't a case or receipt number." });
    render(<RoadNumberForm />);
    fireEvent.change(screen.getByLabelText("Case or receipt number"), { target: { value: "G-100-26059-671463" } });
    fireEvent.click(screen.getByRole("button", { name: "Add to my road" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("That isn't a case or receipt number."));
    expect(capture).not.toHaveBeenCalled();
  });

  it("asks for a receipt's form between the number and the button, and won't send without one", async () => {
    add.mockClear();
    add.mockResolvedValueOnce({ ok: false, needs: "form", message: "" });
    render(<RoadNumberForm submitLabel="Add my case" />);
    fireEvent.change(screen.getByLabelText("Case or receipt number"), { target: { value: "IOE0000000012" } });
    fireEvent.click(screen.getByRole("button", { name: "Add my case" }));
    const question = await screen.findByRole("group", { name: "Which form is the receipt for?" });
    // The question has the focus, so a phone shows it and a screen reader reads it; the way on comes after it.
    expect(question).toHaveFocus();
    const button = screen.getByRole("button", { name: "Add my case" });
    expect(question.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(button);
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Pick the form first."));
    expect(add).toHaveBeenCalledTimes(1);
    add.mockResolvedValueOnce({ ok: true, message: "Added your I-485 receipt to your road." });
    fireEvent.click(screen.getByRole("radio", { name: /the green card application/ }));
    fireEvent.click(screen.getByRole("button", { name: "Add my case" }));
    await waitFor(() => expect(add).toHaveBeenLastCalledWith({ number: "IOE0000000012", form: "I-485" }));
  });

  it("offers every form, the goal's own first and the rare ones a tap further", async () => {
    for (const goal of [null, "perm", "niw", "family", "tps", "h1b", "opt"] as const) {
      const { first, rest } = formsToOffer(PICKABLE_FORMS, goal);
      expect([...first, ...rest].sort(), String(goal)).toEqual([...PICKABLE_FORMS].sort());
      expect(first.length, String(goal)).toBeLessThanOrEqual(7);
    }
    expect(formsToOffer(PICKABLE_FORMS, "tps").first[0]).toBe("I-821");
    expect(formsToOffer(PICKABLE_FORMS, "family").first[0]).toBe("I-130");
    expect(formsToOffer(PICKABLE_FORMS, "h1b").first[0]).toBe("I-129");
  });
});
