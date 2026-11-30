import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

// The page the extension signs in through. It asks for a yes before any token is made, hands the token back only
// through Chrome's address for the extension that asked, and with no extension named it only counts and signs out.

const ID = "abcdefghijklmnopabcdefghijklmnop";
let params = new URLSearchParams();
const connect = vi.fn();
const disconnectAll = vi.fn();
vi.mock("next/navigation", () => ({ useSearchParams: () => params }));
vi.mock("convex/react", () => ({
  useAction: () => connect,
  useMutation: () => disconnectAll,
  useQuery: () => ({ browsers: 2 }),
}));

import { ExtensionConnectClient } from "../ExtensionConnectClient";

const replace = vi.fn();
beforeEach(() => {
  connect.mockReset();
  disconnectAll.mockReset();
  replace.mockReset();
  Object.defineProperty(window, "location", { value: { ...window.location, replace }, configurable: true });
});
afterEach(cleanup);

describe("/settings/extension", () => {
  it("asks for a yes, then hands the token back through Chrome's address in the fragment", async () => {
    params = new URLSearchParams({ connect: ID });
    connect.mockResolvedValue({ ok: true, token: `pt_ext_${"a".repeat(40)}`, redirect: `https://${ID}.chromiumapp.org/connected` });
    render(<ExtensionConnectClient />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Connect the Chrome extension");
    expect(connect).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Connect this browser" }));
    await waitFor(() => expect(replace).toHaveBeenCalledOnce());
    expect(connect).toHaveBeenCalledWith({ extensionId: ID });
    expect(replace).toHaveBeenCalledWith(`https://${ID}.chromiumapp.org/connected#token=pt_ext_${"a".repeat(40)}`);
  });

  it("says Convex's refusal and goes nowhere", async () => {
    params = new URLSearchParams({ connect: ID });
    connect.mockResolvedValue({ ok: false, message: "This isn't the PERM Tracker extension, so it can't sign in here." });
    render(<ExtensionConnectClient />);
    fireEvent.click(screen.getByRole("button", { name: "Connect this browser" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/isn't the PERM Tracker extension/);
    expect(replace).not.toHaveBeenCalled();
  });

  it("cancels back to the extension that asked", () => {
    params = new URLSearchParams({ connect: ID });
    render(<ExtensionConnectClient />);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(replace).toHaveBeenCalledWith(`https://${ID}.chromiumapp.org/connected#error=cancelled`);
  });

  it("treats anything that isn't an extension id as no request: it counts browsers and signs them out", () => {
    params = new URLSearchParams({ connect: "https://evil.example/" });
    render(<ExtensionConnectClient />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Chrome extension");
    expect(screen.getByText("Signed in on 2 browsers")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Connect this browser" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Sign out every browser" }));
    expect(disconnectAll).toHaveBeenCalledOnce();
  });
});
