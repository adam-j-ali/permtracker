import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const add = vi.fn();
vi.mock("convex/react", () => ({
  useConvex: () => ({ query: async () => null }),
 useMutation: () => add }));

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
});
