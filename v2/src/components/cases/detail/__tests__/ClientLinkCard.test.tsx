/**
 * The Overview's "Share with your client" card: it sends one invitation and says why one couldn't go, says where each
 * link stands (invited, failed, ran out, accepted, declined, left) with the address the owner typed and that and when
 * the client accepted, sends an invitation once more, and ends a link only after a confirm.
 */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Id } from "@convex/_generated/dataModel";
import type { ClientLinkRow } from "../ClientLinkCard";

const state = vi.hoisted(() => ({
  rows: undefined as ClientLinkRow[] | undefined,
  /** OWN_CASE_SHARING_OPEN, as clientCaseLinks.ownSharingOpen answers it. */
  open: false as boolean | undefined,
  invite: vi.fn(),
  resend: vi.fn(),
  end: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}));
vi.mock("convex/react", () => ({
  useConvex: () => ({ query: async () => null }),

  useQuery: (ref: string) => (ref === "clientCaseLinks:ownSharingOpen" ? state.open : state.rows),
  useAction: (ref: string) => (ref === "clientCaseLinks:invite" ? state.invite : state.resend),
  useMutation: () => state.end,
}));
vi.mock("@convex/_generated/api", () => ({
  api: {
    clientCaseLinks: {
      forCase: "clientCaseLinks:forCase",
      ownSharingOpen: "clientCaseLinks:ownSharingOpen",
      invite: "clientCaseLinks:invite",
      resend: "clientCaseLinks:resend",
      end: "clientCaseLinks:end",
    },
  },
}));
vi.mock("@/lib/toast", () => ({ toast: { error: state.toastError, success: state.toastSuccess } }));

const { ClientLinkCard, ShareYourCaseCard, linkLine } = await import("../ClientLinkCard");
const { SHARED_VIEW_NEVER, SHARED_VIEW_PARTS } = await import("@convex/lib/clientCaseLinks");
const caseId = "c1" as Id<"cases">;
// 3 PM Eastern on Dec 7 2026.
const AT = Date.parse("2026-12-07T20:00:00Z");
const DAY = 86_400_000;

const row = (over: Partial<ClientLinkRow>): ClientLinkRow => ({
  linkId: "l1" as Id<"clientCaseLinks">,
  status: "invited",
  email: "client@clients.example",
  invitedAt: AT,
  lastSentAt: AT,
  expiresAt: AT + 14 * DAY,
  canResend: true,
  inviteFailed: false,
  acceptedAt: null,
  endedAt: null,
  endedHow: null,
  ...over,
});

describe("sharing a case with a client", () => {
  afterEach(() => {
    state.rows = undefined;
    for (const f of [state.invite, state.resend, state.end, state.toastError, state.toastSuccess]) f.mockReset();
  });

  it("says where each link stands, with the address typed and the day it was accepted", () => {
    const now = AT + DAY;
    expect(linkLine(row({}), now)).toBe("Invited client@clients.example on December 7, 2026. The link works until December 21, 2026.");
    expect(linkLine(row({ inviteFailed: true }), now)).toBe("We couldn't send the invitation to client@clients.example.");
    expect(linkLine(row({}), AT + 15 * DAY)).toBe("The invitation to client@clients.example ran out on December 21, 2026.");
    expect(linkLine(row({ status: "accepted", acceptedAt: AT + DAY }), now)).toBe(
      "client@clients.example accepted on December 8, 2026. The case is in their account, read-only.",
    );
    const ended = { status: "ended" as const, email: null, endedAt: AT + 2 * DAY };
    expect(linkLine(row({ ...ended, endedHow: "declined" }), now)).toBe("Your client declined the invitation on December 9, 2026.");
    expect(linkLine(row({ ...ended, endedHow: "left" }), now)).toBe(
      "Your client ended the link on December 9, 2026, and the case left their account.",
    );
    expect(linkLine(row({ ...ended, endedHow: "expired" }), now)).toBe("The invitation ran out on December 9, 2026 without an answer.");
  });

  it("says the client accepts from an account on the address typed", () => {
    state.rows = [];
    render(<ClientLinkCard caseId={caseId} />);
    // Folded until wanted: the form opens on its button.
    expect(screen.queryByLabelText("Your client's email address")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Invite your client" }));
    expect(screen.getByText(/accept from a PERM Tracker account on this address/)).toBeTruthy();
    expect(screen.getByLabelText("Your client's email address")).toHaveFocus();
  });

  it("sends an invitation and shows the server's reason when it can't", async () => {
    state.rows = [];
    state.invite.mockResolvedValueOnce({ ok: false, message: "That email address doesn't look right." });
    render(<ClientLinkCard caseId={caseId} />);
    fireEvent.click(screen.getByRole("button", { name: "Invite your client" }));
    fireEvent.change(screen.getByLabelText("Your client's email address"), { target: { value: "nope" } });
    fireEvent.click(screen.getByRole("button", { name: /send invitation/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That email address doesn't look right.");
    expect(state.invite).toHaveBeenCalledWith({ caseId, email: "nope" });

    state.invite.mockResolvedValueOnce({ ok: true, sent: true });
    fireEvent.change(screen.getByLabelText("Your client's email address"), { target: { value: "client@clients.example" } });
    fireEvent.click(screen.getByRole("button", { name: /send invitation/i }));
    await waitFor(() => expect(state.toastSuccess).toHaveBeenCalled());
  });

  it("ends an accepted link only after a confirm", async () => {
    state.rows = [row({ status: "accepted", acceptedAt: AT })];
    state.end.mockResolvedValue(null);
    render(<ClientLinkCard caseId={caseId} />);
    fireEvent.click(screen.getByRole("button", { name: "End the link" }));
    expect(state.end).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "End the link" }));
    await waitFor(() => expect(state.end).toHaveBeenCalledWith({ linkId: "l1" }));
  });

  it("sends a waiting invitation once more, and offers no second resend", async () => {
    state.rows = [row({})];
    state.resend.mockResolvedValue({ ok: true, sent: true });
    const { rerender } = render(<ClientLinkCard caseId={caseId} />);
    fireEvent.click(screen.getByRole("button", { name: "Send again" }));
    await waitFor(() => expect(state.resend).toHaveBeenCalledWith({ linkId: "l1" }));
    state.rows = [row({ canResend: false })];
    rerender(<ClientLinkCard caseId={caseId} />);
    expect(screen.queryByRole("button", { name: "Send again" })).toBeNull();
  });

  it("holds the form back once the case has its most links", () => {
    state.rows = [row({ linkId: "a" as Id<"clientCaseLinks"> }), row({ linkId: "b" as Id<"clientCaseLinks"> }), row({ linkId: "c" as Id<"clientCaseLinks"> })];
    render(<ClientLinkCard caseId={caseId} />);
    expect(screen.queryByLabelText("Your client's email address")).toBeNull();
    expect(screen.getByText(/the most a case holds/)).toBeInTheDocument();
  });
});

describe("sharing a person's own case", () => {
  afterEach(() => {
    state.rows = undefined;
    state.open = false;
    for (const f of [state.invite, state.resend, state.end, state.toastError, state.toastSuccess]) f.mockReset();
  });

  it("says, before anything is sent, what the person invited will see and never see", () => {
    state.rows = [];
    render(<ClientLinkCard caseId={caseId} own />);
    expect(screen.getByRole("heading", { name: "Share your case" })).toBeInTheDocument();
    expect(screen.getByText(/They'll see your case read-only in their own account/)).toBeInTheDocument();
    const seen = within(screen.getByRole("list", { name: "What they'll see" })).getAllByRole("listitem");
    expect(seen.map((li) => li.textContent)).toEqual(SHARED_VIEW_PARTS.map((p) => p.says));
    // The line keeps "I-94" whole in a span of its own, so it's read whole off its paragraph.
    expect(screen.getByText((_, el) => el?.tagName === "P" && el.textContent === SHARED_VIEW_NEVER)).toBeInTheDocument();
    expect(screen.getByLabelText("Their email address")).toBeInTheDocument();
  });

  it("leaves the employer line off a case that holds no employer or job, and keeps it on one that does", () => {
    state.rows = [];
    const { unmount } = render(<ClientLinkCard caseId={caseId} own caseData={{ caseBasis: "family", employerName: "", positionTitle: "" }} />);
    const family = within(screen.getByRole("list", { name: "What they'll see" })).getAllByRole("listitem").map((li) => li.textContent);
    expect(family).not.toContain(SHARED_VIEW_PARTS[0]!.says);
    expect(family).toHaveLength(SHARED_VIEW_PARTS.length - 1);
    unmount();
    render(<ClientLinkCard caseId={caseId} own caseData={{ caseBasis: "family", employerName: "Acme" }} />);
    const held = within(screen.getByRole("list", { name: "What they'll see" })).getAllByRole("listitem").map((li) => li.textContent);
    expect(held).toContain(SHARED_VIEW_PARTS[0]!.says);
  });

  it("names the person invited, never a client, once their address is gone", () => {
    const ended = row({ status: "ended", email: null, endedAt: AT, endedHow: "declined" });
    expect(linkLine(ended, AT, "the person you invited")).toBe("The person you invited declined the invitation on December 7, 2026.");
  });

  it("hides while OWN_CASE_SHARING_OPEN is off or unread, and for a case that can't be shared", () => {
    state.rows = [];
    const road = { caseBasis: "employment" };
    for (const open of [false, undefined]) {
      state.open = open;
      const { container, unmount } = render(<ShareYourCaseCard caseId={caseId} caseData={road} />);
      expect(container).toBeEmptyDOMElement();
      unmount();
    }
    state.open = true;
    for (const caseData of [{ householdRole: "spouse" }, { caseBasis: "asylum" }, { isSample: true }]) {
      const { container, unmount } = render(<ShareYourCaseCard caseId={caseId} caseData={caseData} />);
      expect(container).toBeEmptyDOMElement();
      unmount();
    }
    render(<ShareYourCaseCard caseId={caseId} caseData={road} />);
    expect(screen.getByRole("heading", { name: "Share your case" })).toBeInTheDocument();
  });
});
