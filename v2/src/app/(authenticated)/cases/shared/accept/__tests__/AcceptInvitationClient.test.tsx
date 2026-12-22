/**
 * The page an invitation to a shared case opens. It reads the key from after the `#` and only reads the invitation:
 * opening the page accepts nothing, and only the Accept button does (then it opens the case). Decline is one click.
 * A link without its key, and every refusal, say so plainly.
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  invitation: undefined as unknown,
  queryArgs: [] as unknown[],
  accept: vi.fn(),
  decline: vi.fn(),
  replace: vi.fn(),
}));
vi.mock("convex/react", () => ({
  useQuery: (_ref: unknown, args: unknown) => {
    state.queryArgs.push(args);
    return args === "skip" ? undefined : state.invitation;
  },
  useMutation: (ref: string) => (ref === "clientCaseLinks:accept" ? state.accept : state.decline),
}));
vi.mock("@convex/_generated/api", () => ({
  api: {
    clientCaseLinks: {
      invitation: "clientCaseLinks:invitation",
      accept: "clientCaseLinks:accept",
      decline: "clientCaseLinks:decline",
    },
  },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: state.replace, push: vi.fn() }) }));

const { AcceptInvitationClient } = await import("../AcceptInvitationClient");

const KEY = `pcl_${"Zx9".repeat(13)}q`;
const open = { state: "open", inviter: "Jordan Lee", caseLine: "Robotics Engineer at ACME Robotics", expiresAt: Date.now() + 86_400_000, mayShowAccount: false };

describe("the invitation page", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", `/cases/shared/accept#${KEY}`);
  });
  afterEach(() => {
    state.invitation = undefined;
    state.queryArgs = [];
    for (const f of [state.accept, state.decline, state.replace]) f.mockReset();
    window.history.replaceState(null, "", "/");
  });

  it("shows the invitation and accepts nothing until the button is pressed", async () => {
    state.invitation = open;
    render(<AcceptInvitationClient />);
    expect(await screen.findByText("Robotics Engineer at ACME Robotics")).toBeInTheDocument();
    expect(screen.getByText(/Jordan Lee invited you to see this case/)).toBeInTheDocument();
    expect(screen.getByText(/Jordan Lee sees only that you accepted, never anything else in your account/)).toBeInTheDocument();
    expect(state.queryArgs).toContainEqual({ key: KEY });
    expect(state.accept).not.toHaveBeenCalled();
    expect(state.decline).not.toHaveBeenCalled();

    state.accept.mockResolvedValue({ ok: true, linkId: "link1" });
    fireEvent.click(screen.getByRole("button", { name: /accept and see the case/i }));
    await waitFor(() => expect(state.accept).toHaveBeenCalledWith({ key: KEY }));
    await waitFor(() => expect(state.replace).toHaveBeenCalledWith("/cases/shared/link1"));
  });

  it("back from sign-in with no key in its address, it takes the one the sign-in page kept for this tab", async () => {
    window.history.replaceState(null, "", "/cases/shared/accept");
    window.sessionStorage.setItem("pt-client-link-key", KEY);
    state.invitation = open;
    render(<AcceptInvitationClient />);
    expect(await screen.findByText("Robotics Engineer at ACME Robotics")).toBeInTheDocument();
    expect(state.queryArgs).toContainEqual({ key: KEY });
    expect(window.sessionStorage.getItem("pt-client-link-key")).toBeNull();
  });

  it("declines with one click and takes the key out of the address", async () => {
    state.invitation = open;
    state.decline.mockResolvedValue({ ok: true });
    render(<AcceptInvitationClient />);
    fireEvent.click(await screen.findByRole("button", { name: /decline/i }));
    expect(await screen.findByText("You declined the invitation")).toBeInTheDocument();
    expect(state.decline).toHaveBeenCalledWith({ key: KEY });
    expect(window.location.hash).toBe("");
  });

  it("says a refusal plainly and stays put", async () => {
    state.invitation = open;
    state.accept.mockResolvedValue({ ok: false, message: "This invitation has expired. Ask whoever sent it to invite you again." });
    render(<AcceptInvitationClient />);
    fireEvent.click(await screen.findByRole("button", { name: /accept and see the case/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent("This invitation has expired.");
    expect(state.replace).not.toHaveBeenCalled();
  });

  it("asks nothing of the server for a link without its key", () => {
    window.history.replaceState(null, "", "/cases/shared/accept");
    render(<AcceptInvitationClient />);
    expect(screen.getByText("This link is missing its key")).toBeInTheDocument();
    expect(state.queryArgs.every((a) => a === "skip")).toBe(true);
  });

  it.each([
    [{ state: "invalid" }, "This invitation isn't valid anymore"],
    [{ state: "used" }, "This invitation was already used"],
    [{ state: "yours", linkId: "link1" }, "You already accepted this invitation"],
    [{ state: "own", caseId: "case1" }, "This is your own case"],
    [{ ...open, expiresAt: Date.now() - 1 }, "This invitation has expired"],
  ])("says what happened for %o", (invitation, heading) => {
    state.invitation = invitation;
    render(<AcceptInvitationClient />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(heading);
    expect(screen.queryByRole("button", { name: /accept and see the case/i })).toBeNull();
  });
});
