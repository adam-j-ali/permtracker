import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

import { rememberCarriedNumber } from "@/lib/carriedCase";

// Our records and DOL's record are read over the network (src/lib/myCase/fillFromDol.ts): none here, at once.
vi.stubGlobal("fetch", async () => ({ ok: false, json: async () => ({}) }));


/**
 * A signed-in person who chose "Save it to my road" under a lookup lands on the dashboard with the number
 * (src/lib/carriedCase.ts). The card offers "Add to my road" through the road's own box, which calls the road's one
 * add path (convex/myRoad.ts) with the number, and the receipt's form when the lookup knew it.
 */
const onboarding = vi.hoisted(() => ({ showWizard: false }));
vi.mock("@/components/onboarding/OnboardingProvider", () => ({
  useOnboardingOptional: () => ({ showWizard: onboarding.showWizard }),
}));
const add = vi.hoisted(() => vi.fn());
vi.mock("convex/react", () => ({
  useConvex: () => ({ query: async () => null }),
  // Which switched roads are offered (myRoad.openRoads): not yet answered, so none is.
  useQuery: () => undefined,
 useMutation: () => add }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("@/lib/toast", () => ({ toast }));

const { CarriedNumberCard } = await import("../CarriedNumberCard");

describe("the dashboard's card for a number brought from a lookup", () => {
  beforeEach(() => {
    onboarding.showWizard = false;
    add.mockReset();
    toast.success.mockReset();
    window.localStorage.clear();
  });
  afterEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, "", "/");
  });

  it("offers Add to my road with the number from the address, and adds it with one press", async () => {
    window.history.replaceState(null, "", "/dashboard?road=G-100-26059-671463");
    add.mockResolvedValueOnce({ ok: true, message: "Added your PERM case to your road. We'll email you when DOL decides it." });
    render(<CarriedNumberCard />);
    expect(screen.getByRole("heading", { name: "The PERM case you looked up" })).toBeInTheDocument();
    expect(screen.getByLabelText("Case or receipt number")).toHaveValue("G-100-26059-671463");
    fireEvent.click(screen.getByRole("button", { name: "Add to my road" }));
    await waitFor(() => expect(add).toHaveBeenCalledWith({ number: "G-100-26059-671463" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Added your PERM case to your road. We'll email you when DOL decides it."));
    // Once it's on the road, the number is dropped from the address and the card goes.
    expect(window.location.search).toBe("");
    expect(screen.queryByRole("heading", { name: /you looked up/ })).toBeNull();
  });

  it("sends a receipt with the form the lookup read, so nothing is asked", async () => {
    rememberCarriedNumber({ number: "IOE0000000011", form: "I-485" });
    add.mockResolvedValueOnce({ ok: true, message: "Added your I-485 receipt to your road." });
    render(<CarriedNumberCard />);
    expect(screen.getByRole("heading", { name: "The I-485 receipt you looked up" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add to my road" }));
    await waitFor(() => expect(add).toHaveBeenCalledWith({ number: "IOE0000000011", form: "I-485" }));
  });

  it("keeps the number when the road refuses it, and goes when dismissed", async () => {
    rememberCarriedNumber({ number: "G-100-26059-671463" });
    add.mockResolvedValueOnce({ ok: false, message: "Your road already holds a different PERM case (G-100-25001-000001)." });
    render(<CarriedNumberCard />);
    fireEvent.click(screen.getByRole("button", { name: "Add to my road" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Your road already holds a different PERM case"));
    expect(window.localStorage.getItem("pt:lookup-number")).not.toBeNull();
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    });
    expect(screen.queryByRole("heading", { name: /you looked up/ })).toBeNull();
    expect(window.localStorage.getItem("pt:lookup-number")).toBeNull();
  });

  it("stays out of the way while setup takes the number, and when there's none", () => {
    onboarding.showWizard = true;
    rememberCarriedNumber({ number: "G-100-26059-671463" });
    const { unmount } = render(<CarriedNumberCard />);
    expect(screen.queryByRole("heading", { name: /you looked up/ })).toBeNull();
    unmount();
    onboarding.showWizard = false;
    window.localStorage.clear();
    render(<CarriedNumberCard />);
    expect(screen.queryByRole("heading", { name: /you looked up/ })).toBeNull();
  });
});
