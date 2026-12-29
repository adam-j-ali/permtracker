/** The consent page: nothing is approved by arriving, signed out keeps the request whole, and its address stays private. */
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { isPrivatePath } from "@/lib/analyticsRedact";
import { authPageHref } from "@/lib/auth/returnTo";

const auth = { isLoading: false, isAuthenticated: true };
const approve = vi.fn();
vi.mock("convex/react", () => ({
  useConvexAuth: () => auth,
  useQuery: () => ({ email: "someone@example.com" }),
  useAction: () => approve,
}));

const { Consent, Resume } = await import("../Consent");

const replace = vi.fn();
const request = {
  client: { name: "Claude Code", loopback: true },
  clientId: "https://claude.ai/oauth/claude-code-client-metadata",
  redirectUri: "http://localhost:5555/callback",
  challenge: "c".repeat(43),
  state: "s1",
};
const query = `?client_id=x&state=${"s".repeat(900)}`;

beforeEach(() => {
  Object.assign(auth, { isLoading: false, isAuthenticated: true });
  approve.mockReset();
  replace.mockReset();
  sessionStorage.clear();
  vi.stubGlobal("location", { search: query, replace });
});

describe("the consent page", () => {
  it("names the app, where it goes back and the account, and approves only on Allow", async () => {
    approve.mockResolvedValue({ ok: true, redirect: "http://localhost:5555/callback?code=x" });
    render(<Consent request={request} />);
    expect(screen.getByText("localhost:5555")).toBeTruthy();
    expect(screen.getByText("someone@example.com").hasAttribute("data-private")).toBe(true);
    expect(screen.getByText(/started this on your computer/)).toBeTruthy();
    expect(approve).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Allow" }));
    await vi.waitFor(() => expect(replace).toHaveBeenCalledWith("http://localhost:5555/callback?code=x"));
  });

  it("sends a Cancel back as access_denied, naming who answered", () => {
    render(<Consent request={request} />);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    const back = new URL(replace.mock.calls[0]![0] as string);
    expect(Object.fromEntries(back.searchParams)).toEqual({ error: "access_denied", state: "s1", iss: "https://permtracker.app" });
    expect(approve).not.toHaveBeenCalled();
  });

  it("keeps a signed-out request in the tab, whole, and brings it back", () => {
    auth.isAuthenticated = false;
    render(<Consent request={request} />);
    expect(replace).toHaveBeenCalledWith("/login?next=/connect-app");
    replace.mockReset();
    render(<Resume />);
    expect(replace).toHaveBeenCalledWith(`/connect-app${query}`);
    expect(sessionStorage.length).toBe(0);
  });

  it("keeps its way back through sign-up too", () => {
    expect(authPageHref("/signup", "?next=/connect-app", "")).toBe("/signup?next=%2Fconnect-app");
  });

  it("is never measured: its address carries the app's one-time values", () => {
    expect(isPrivatePath("/connect-app")).toBe(true);
  });
});
