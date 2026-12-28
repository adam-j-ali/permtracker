import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useEffect, useState } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

/**
 * A refused sign-up says nothing about whether the address has an account (Nov 4 2026).
 *
 * In production Convex masks Convex Auth's "Account <email> already exists" as a bare "[Request ID: ...] Server
 * Error", the same words every other server failure gets. The page used to answer any masked error with "This
 * email already has an account", which told anyone typing an address whether it held one, and was wrong for every
 * other failure. Both now get one neutral sentence with the ways in for someone who has an account, each keeping
 * the page to come back to; a rate limit or a dropped connection still gets its own words, checked first; and a
 * refusal is one PostHog event and a breadcrumb, never a Sentry issue per press.
 */

const { signIn, push, toastSuccess, capture, captureError, toastError, verifyCheck, widget, refusal, session, sendOn } = vi.hoisted(() => ({
  session: { token: null as string | null },
  sendOn: vi.fn(),
  refusal: { answer: { status: "success", data: false } as { status: string; data?: boolean }, asked: [] as unknown[] },
  signIn: vi.fn(),
  push: vi.fn(),
  verifyCheck: vi.fn(),
  widget: { mounts: 0, auto: true, solve: null as null | (() => void) },
  capture: vi.fn(),
  captureError: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}));

vi.mock("@/lib/auth/sendOn", async (real) => ({ ...(await real<typeof import("@/lib/auth/sendOn")>()), sendOn }));
vi.mock("@convex-dev/auth/react", () => ({ useAuthActions: () => ({ signIn }), useAuthToken: () => session.token }));
vi.mock("convex/react", () => ({
  useAction: () => verifyCheck,
  useMutation: () => vi.fn().mockResolvedValue(null),
  useQuery_experimental: ({ args }: { args: unknown }) => {
    refusal.asked.push(args);
    return args === "skip" ? { status: "pending" } : refusal.answer;
  },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), usePathname: () => "/signup" }));
vi.mock("@/lib/toast", () => ({
  toast: { success: toastSuccess, error: toastError, warning: vi.fn() },
  updateToastAuthState: vi.fn(),
}));
vi.mock("@/lib/analytics", () => ({ analytics: { capture }, analyticsOffHere: () => true }));
vi.mock("@/lib/ga4Counts", () => ({ countNewAccount: vi.fn() }));
vi.mock("@/lib/sentry", () => ({ captureError, addBreadcrumb: vi.fn() }));
// The real widget loads Cloudflare's script; this one passes the check as soon as it mounts.
vi.mock("@/components/auth/AuthTurnstile", () => ({
  AuthTurnstile: ({ onVerify }: { onVerify: (token: string) => void }) => {
    // One token per mount, as Cloudflare's widget gives. It arrives at once unless a test holds it
    // back (`widget.auto = false`), which is the moment a real widget is still working.
    const [token] = useState(() => {
      widget.mounts += 1;
      return `turnstile-token-${widget.mounts}`;
    });
    useEffect(() => {
      if (widget.auto) onVerify(token);
      else widget.solve = () => onVerify(token);
    }, [onVerify, token]);
    return null;
  },
}));

import { AUTH_MAIL_NOT_SENT, AUTH_MAIL_REFUSED } from "@convex/lib/authMailGate";
import { askWaitingTab } from "@/lib/auth/codeTabs";
import { SignupPageClient } from "../SignupPageClient";

const MASKED = "[CONVEX A(auth:signIn)] [Request ID: 51c34f59011c0f6b] Server Error";

async function submitWith(error: Error) {
  signIn.mockRejectedValueOnce(error);
  render(<SignupPageClient />);
  fireEvent.click(screen.getByRole("radio", { name: /Managing cases/ }));
  fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: "person@example.com" } });
  fireEvent.change(screen.getByLabelText(/^Password/, { selector: "input" }), {
    target: { value: "a-long-password" },
  });
  const button = await screen.findByRole("button", { name: "Create account" });
  fireEvent.click(button);
  await waitFor(() => expect(signIn).toHaveBeenCalled());
}

beforeEach(() => {
  vi.clearAllMocks();
  widget.mounts = 0;
  widget.auto = true;
  widget.solve = null;
  refusal.answer = { status: "success", data: false };
  refusal.asked.length = 0;
  verifyCheck.mockResolvedValue({ success: true, pass: "one-time-pass" });
  window.history.replaceState(null, "", "/signup?next=%2Fcases%2Fabc");
});

afterEach(() => {
  window.history.replaceState(null, "", "/");
});

describe("a refused sign-up", () => {
  it.each([
    ["a masked server error", new Error(MASKED), "masked"],
    ["Convex Auth's own 'already exists'", new Error("Account person@example.com already exists"), "exists"],
    ["an address an account left this week", new Error(`${MASKED} Uncaught ConvexError: An account that used this address just changed its email, so the address can't open a new account for a few days. Try again next week, or use another address. Called by client`), "masked"],
  ])("answers %s with the neutral sentence and the ways in", async (_label, error, kind) => {
    await submitWith(error);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(
      "We couldn't create that account. If you already have one, sign in or reset your password.",
    );
    expect(alert.textContent).not.toMatch(/already has an account/i);
    const signInLink = screen.getByRole("link", { name: "sign in" });
    const resetLink = screen.getByRole("link", { name: "reset your password" });
    expect(signInLink.getAttribute("href")).toBe("/login?next=%2Fcases%2Fabc");
    expect(resetLink.getAttribute("href")).toBe("/reset-password?next=%2Fcases%2Fabc");

    expect(capture).toHaveBeenCalledWith("signup_refused", { kind });
    expect(capture.mock.calls.filter(([name]) => name === "signup_refused")).toHaveLength(1);
    expect(captureError).not.toHaveBeenCalled();
    expect(toastError).not.toHaveBeenCalled();
  });

  it("keeps a rate limit's own words, checked before the refusal", async () => {
    await submitWith(new Error("Too many attempts. Try again in 10 minutes."));
    await waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(screen.queryByRole("alert")).toBeNull();
    expect(capture).not.toHaveBeenCalledWith("signup_refused", expect.anything());
  });

  it("says a code that didn't leave, and never that the address may have an account", async () => {
    await submitWith(new Error(`${MASKED} Uncaught ConvexError: ${AUTH_MAIL_NOT_SENT} Called by client`));
    await waitFor(() => expect(toastError).toHaveBeenCalledWith(AUTH_MAIL_NOT_SENT));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps a dropped connection's own words", async () => {
    await submitWith(new TypeError("Failed to fetch"));
    await waitFor(() => expect(toastError).toHaveBeenCalledWith(expect.stringMatching(/Network error/)));
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("asking for a second code", () => {
  // The first request spends the security token. Coming back from the code
  // step used to leave that spent token in place, so the button was live at
  // once and a quick press sent the old token: "Security check failed."
  it("waits for a fresh security token, and never sends the one the first request spent", async () => {
    signIn.mockResolvedValue({ signingIn: false });
    render(<SignupPageClient />);
    fireEvent.click(screen.getByRole("radio", { name: /Waiting on my own case/ }));
    fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: "person@example.com" } });
    fireEvent.change(screen.getByLabelText(/^Password/, { selector: "input" }), {
      target: { value: "a-long-password" },
    });
    fireEvent.click(await screen.findByRole("button", { name: "Create account" }));

    // Back from the code step, with the widget still working on its next token.
    widget.auto = false;
    fireEvent.click(await screen.findByRole("button", { name: /Back to signup/ }));
    // A press before the fresh token is held, and says why; the spent token is never sent.
    fireEvent.click(await screen.findByRole("button", { name: "Create account" }));
    expect(await screen.findByText(/The security check is still running/)).toBeInTheDocument();
    expect(verifyCheck).toHaveBeenCalledTimes(1);

    // The widget finishes: the button comes back, and the second request carries the new token.
    await waitFor(() => expect(widget.solve).not.toBeNull());
    act(() => widget.solve?.());
    fireEvent.click(await screen.findByRole("button", { name: "Create account" }));
    await waitFor(() => expect(verifyCheck).toHaveBeenCalledTimes(2));
    const tokens = verifyCheck.mock.calls.map((call) => (call[0] as { token: string }).token);
    expect(new Set(tokens).size).toBe(2);
  });

  // Every way a try can fail spends the token, a taken address and a refused check alike.
  it.each([
    ["the account is refused", () => signIn.mockRejectedValueOnce(new Error("Failed to fetch"))],
    ["the check itself is refused", () => verifyCheck.mockResolvedValueOnce({ success: false, error: "Security check failed." })],
  ])("runs the check again when %s, so the next try has its own token", async (_label, fail) => {
    fail();
    signIn.mockResolvedValue({ signingIn: false });
    render(<SignupPageClient />);
    fireEvent.click(screen.getByRole("radio", { name: /Waiting on my own case/ }));
    fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: "person@example.com" } });
    fireEvent.change(screen.getByLabelText(/^Password/, { selector: "input" }), { target: { value: "a-long-password" } });
    fireEvent.click(await screen.findByRole("button", { name: "Create account" }));
    await waitFor(() => expect(toastError).toHaveBeenCalled());
    fireEvent.click(await screen.findByRole("button", { name: "Create account" }));
    await waitFor(() => expect(verifyCheck).toHaveBeenCalledTimes(2));
    expect(verifyCheck.mock.calls.map((call) => (call[0] as { token: string }).token)).toEqual(["turnstile-token-1", "turnstile-token-2"]);
  });
});

describe("an address handed over by an alert form", () => {
  afterEach(() => window.sessionStorage.clear());

  it("fills the email box with the address the alert form just used, once", async () => {
    window.sessionStorage.setItem("pt:signup-email", "follower@example.com");
    render(<SignupPageClient />);
    await waitFor(() => expect((screen.getByLabelText(/^Email/) as HTMLInputElement).value).toBe("follower@example.com"));
    expect(window.sessionStorage.getItem("pt:signup-email")).toBeNull();
  });

  it("starts empty with nothing handed over", () => {
    render(<SignupPageClient />);
    expect((screen.getByLabelText(/^Email/) as HTMLInputElement).value).toBe("");
  });
});

describe("which one are you, asked first", () => {
  it("never stops a press while it's unanswered: setup asks it instead", async () => {
    window.localStorage.removeItem("pt-signup-side");
    render(<SignupPageClient />);
    expect(screen.getByRole("group", { name: "Which one are you?" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Sign up with Google/ }));
    await waitFor(() => expect(signIn).toHaveBeenCalledWith("google", expect.anything()));
    expect(window.localStorage.getItem("pt-signup-side")).toBeNull();
  });

  it("remembers the answer for setup when there is one", () => {
    window.localStorage.removeItem("pt-signup-side");
    render(<SignupPageClient />);
    fireEvent.click(screen.getByRole("radio", { name: /Waiting on my own case/ }));
    expect(window.localStorage.getItem("pt-signup-side")).toBe("waiting");
  });
});

describe("a code its address refused", () => {
  async function toCodeStep() {
    signIn.mockResolvedValue({ signingIn: false });
    const page = render(<SignupPageClient />);
    fireEvent.click(screen.getByRole("radio", { name: /Waiting on my own case/ }));
    fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: "person@exmaple.com" } });
    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: "Pat Lee" } });
    fireEvent.change(screen.getByLabelText(/^Password/, { selector: "input" }), { target: { value: "a-long-password" } });
    fireEvent.click(await screen.findByRole("button", { name: "Create account" }));
    await screen.findByLabelText("Verification code");
    return page;
  }

  it("says so beside the way back, and keeps what was typed apart from the password", async () => {
    refusal.answer = { status: "success", data: true };
    await toCodeStep();
    expect(screen.getByRole("alert").textContent).toBe(
      "We couldn't deliver the code to person@exmaple.com. Check the spelling, or use another address.",
    );
    expect(screen.queryByText(/We've sent a 12-character/)).toBeNull();
    // One way back. The box stays, for an address that passes its mail on.
    expect(screen.queryByRole("button", { name: "Back to signup" })).toBeNull();
    expect(screen.getByRole("button", { name: "Verify email" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Change the address" }));
    const email = screen.getByLabelText<HTMLInputElement>(/^Email/);
    expect(email.value).toBe("person@exmaple.com");
    expect(document.activeElement).toBe(email);
    expect(screen.getByLabelText<HTMLInputElement>(/^Name/).value).toBe("Pat Lee");
    expect(screen.getByRole<HTMLInputElement>("radio", { name: /Waiting on my own case/ })).toBeChecked();
    expect(screen.getByLabelText<HTMLInputElement>(/^Password/, { selector: "input" }).value).toBe("");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("tells the tab its email opened the address, and moves on once that tab has signed in", async () => {
    window.localStorage.clear();
    window.history.replaceState(null, "", "/signup");
    const heard = vi.fn();
    const page = await toCodeStep();
    const stop = askWaitingTab("code", heard);
    // The answer crosses a real channel, which a busy machine delivers late: wait as long as the second tab listens.
    await waitFor(() => expect(heard).toHaveBeenCalledWith({ email: "person@exmaple.com", page: "signup", onward: "/dashboard" }), { timeout: 3_000 });
    stop();
    expect(sendOn).not.toHaveBeenCalled();
    session.token = `h.${btoa(JSON.stringify({ sub: "user|other-tab" }))}.s`;
    page.rerender(<SignupPageClient />);
    expect(sendOn).toHaveBeenCalledWith("/dashboard");
    session.token = null;
  });

  it("asks with the key this sign-up sent, a new one each time, and only on the code step", async () => {
    await toCodeStep();
    const sent = (n: number) => (signIn.mock.calls[n]![1] as FormData).get("codeKey");
    expect(sent(0)).toMatch(/^[0-9a-f]{64}$/);
    expect(refusal.asked.at(-1)).toEqual({ key: sent(0) });
    expect(screen.getByText(/We've sent a 12-character/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Back to signup" }));
    expect(refusal.asked.at(-1)).toBe("skip");
    fireEvent.click(await screen.findByRole("button", { name: "Create account" }));
    await screen.findByLabelText("Verification code");
    expect(sent(1)).toMatch(/^[0-9a-f]{64}$/);
    expect(sent(1)).not.toBe(sent(0));
    expect(refusal.asked.at(-1)).toEqual({ key: sent(1) });
  });

  it.each([["error"], ["pending"]])("says nothing while the answer is %s", async (status) => {
    refusal.answer = { status };
    await toCodeStep();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("button", { name: "Back to signup" })).toBeTruthy();
  });
});

describe("Back from the code step", () => {
  it("returns to the form as it was filled in, and Forward to the code box", async () => {
    window.history.replaceState({ __NA: true }, "", "/signup");
    signIn.mockResolvedValueOnce({ signingIn: false });
    render(<SignupPageClient />);
    fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: "person@example.com" } });
    fireEvent.change(screen.getByLabelText(/^Password/, { selector: "input" }), { target: { value: "a-long-password" } });
    fireEvent.click(await screen.findByRole("button", { name: "Create account" }));
    const code = await screen.findByLabelText(/^Verification code/i);
    expect(document.activeElement).toBe(code);
    // Read out with the box, since the cursor goes past the sentence above it.
    expect(code).toHaveAccessibleDescription(expect.stringContaining("person@example.com"));
    act(() => window.history.back());
    expect((await screen.findByLabelText<HTMLInputElement>(/^Email/)).value).toBe("person@example.com");
    act(() => window.history.forward());
    await screen.findByLabelText(/^Verification code/i);
    expect(signIn).toHaveBeenCalledTimes(1);
  });
});

describe("another code", () => {
  async function onCodeStep() {
    signIn.mockResolvedValueOnce({ signingIn: false });
    render(<SignupPageClient />);
    fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: "person@example.com" } });
    fireEvent.change(screen.getByLabelText(/^Password/, { selector: "input" }), { target: { value: "a-long-password" } });
    fireEvent.click(await screen.findByRole("button", { name: "Create account" }));
    return screen.findByLabelText<HTMLInputElement>(/^Verification code/i);
  }
  const ask = () => fireEvent.click(screen.getByRole("button", { name: "Ask for another code" }));

  it("is sent as signing in would, so it needs no second security check, and empties the box for it", async () => {
    const code = await onCodeStep();
    fireEvent.change(code, { target: { value: "OLDCODE" } });
    signIn.mockResolvedValueOnce({ signingIn: false });
    ask();
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith("Another code is on its way. Only the newest one works."));
    const [first, second] = signIn.mock.calls.map((c) => Object.fromEntries(c[1] as FormData)) as Record<string, string>[];
    expect(second).toEqual({ flow: "signIn", email: "person@example.com", password: "a-long-password", codeKey: expect.stringMatching(/^[0-9a-f]{64}$/) });
    expect(second!.codeKey).not.toBe(first!.codeKey);
    expect(verifyCheck).toHaveBeenCalledTimes(1);
    expect(code.value).toBe("");
    expect(document.activeElement).toBe(code);
  });

  it("goes in when the address was verified somewhere else meanwhile", async () => {
    await onCodeStep();
    signIn.mockResolvedValueOnce({ signingIn: true });
    ask();
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(toastError).not.toHaveBeenCalled();
  });

  it("refused by the hour's limit says so, and keeps what's typed", async () => {
    const code = await onCodeStep();
    fireEvent.change(code, { target: { value: "ABCD" } });
    signIn.mockRejectedValueOnce(new Error(`${MASKED} Uncaught ConvexError: ${AUTH_MAIL_REFUSED} Called by client`));
    ask();
    await waitFor(() => expect(toastError).toHaveBeenCalledWith(AUTH_MAIL_REFUSED));
    expect(code.value).toBe("ABCD");
  });
});
