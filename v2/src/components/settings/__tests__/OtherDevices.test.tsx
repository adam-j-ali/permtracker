import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const server = vi.hoisted(() => ({
  read: { status: "success", data: null } as { status: string; data?: { devices: boolean; extension: boolean } | null },
  signOut: vi.fn(),
  failed: vi.fn(),
  here: vi.fn(),
}));
vi.mock("convex/react", () => ({
  useQuery_experimental: () => server.read,
  useMutation: (ref: Parameters<typeof getFunctionName>[0]) => (getFunctionName(ref) === "accountLock:signOutElsewhere" ? server.signOut : vi.fn()),
}));
vi.mock("@/lib/contexts/AuthContext", () => ({ useAuthContext: () => ({ isSigningOut: false }) }));
vi.mock("@/lib/errors", () => ({ handleOperationError: server.failed }));
vi.mock("@/lib/pushSubscription", () => ({ pushAddressHere: server.here }));

import OtherDevices from "../OtherDevices";

const says = () => screen.getByRole("status").textContent;
const button = () => screen.queryByRole("button", { name: "Sign out my other devices" });

describe("signing out the other devices, in Settings", () => {
  beforeEach(() => {
    server.signOut.mockReset().mockResolvedValue(null);
    server.failed.mockReset();
    server.here.mockReset().mockResolvedValue(null);
  });

  it("draws nothing until the server has answered", () => {
    for (const read of [{ status: "pending" }, { status: "error" }, { status: "success", data: null }]) {
      server.read = read;
      const { container, unmount } = render(<OtherDevices />);
      expect(container).toBeEmptyDOMElement();
      unmount();
    }
  });

  it("signs them out, says so where the keyboard is, and takes the button away", async () => {
    server.read = { status: "success", data: { devices: true, extension: false } };
    const { rerender } = render(<OtherDevices />);
    expect(says()).toBe("This signs you out everywhere but here.");
    fireEvent.click(button()!);
    await waitFor(() => expect(says()).toBe("Your other devices are signed out. This one stays signed in."));
    expect(document.activeElement).toBe(screen.getByRole("status"));
    server.read = { status: "success", data: { devices: false, extension: false } };
    rerender(<OtherDevices />);
    expect(button()).toBeNull();
    expect(says()).toBe("Your other devices are signed out. This one stays signed in.");
  });

  it("says which browser it was pressed in, so that one keeps the account's notifications", async () => {
    server.read = { status: "success", data: { devices: true, extension: false } };
    server.here.mockResolvedValue("https://fcm.googleapis.com/fcm/send/here");
    server.signOut.mockResolvedValue(false);
    const { unmount } = render(<OtherDevices />);
    fireEvent.click(button()!);
    await waitFor(() => expect(server.signOut).toHaveBeenCalledExactlyOnceWith({ here: "https://fcm.googleapis.com/fcm/send/here" }));
    unmount();
    server.here.mockResolvedValue(null);
    server.signOut.mockResolvedValue(true);
    render(<OtherDevices />);
    fireEvent.click(button()!);
    await waitFor(() => expect(says()).toBe("Your other devices are signed out, and your account's notifications no longer go to them. This one stays signed in."));
    expect(server.signOut).toHaveBeenLastCalledWith({ here: null });
  });

  it("names the extension only to someone who uses it, and offers nothing when this is the only one", () => {
    server.read = { status: "success", data: { devices: false, extension: true } };
    const { unmount } = render(<OtherDevices />);
    expect(says()).toMatch(/Chrome extension/);
    unmount();
    server.read = { status: "success", data: { devices: false, extension: false } };
    render(<OtherDevices />);
    expect(says()).toBe("This is the only device you're signed in on.");
    expect(button()).toBeNull();
  });

  it("keeps the button when it didn't work, and never says it did", async () => {
    server.read = { status: "success", data: { devices: true, extension: false } };
    server.signOut.mockRejectedValue(new Error("network"));
    render(<OtherDevices />);
    fireEvent.click(button()!);
    await waitFor(() => expect(server.failed).toHaveBeenCalledTimes(1));
    expect(says()).toBe("This signs you out everywhere but here.");
    expect(button()).not.toBeNull();
  });
});
