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

import { RoadNumberForm } from "../RoadNumberForm";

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
});
