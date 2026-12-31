import { beforeEach, describe, expect, it, vi } from "vitest";
import { useEffect } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

/**
 * A reset code is sent only with the pass a passed security check returns: the server refuses a reset without
 * one (guardCodeFlows in convex/lib/turnstilePass.ts), so the form has to send it. A refusal says the check
 * expired, never the "we've sent a code" the page shows for an address with no account.
 */

const { signIn, toastError, toastSuccess, push, server } = vi.hoisted(() => ({
  signIn: vi.fn(),
  push: vi.fn(),
  server: { signedIn: true, read: { status: "success", data: [] } as { status: string; data?: string[] | null } },
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}));

vi.mock("@convex-dev/auth/react", () => ({ useAuthActions: () => ({ signIn }), useAuthToken: () => null }));
vi.mock("convex/react", () => ({
  useAction: () => vi.fn().mockResolvedValue({ success: true, pass: "one-time-pass" }),
  useMutation: () => vi.fn().mockResolvedValue(null),
  useConvexAuth: () => ({ isAuthenticated: server.signedIn }),
  useQuery_experimental: ({ args }: { args: unknown }) => (args === "skip" ? { status: "pending" } : server.read),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), usePathname: () => "/reset-password" }));
vi.mock("@/lib/toast", () => ({
  toast: { success: toastSuccess, error: toastError, warning: vi.fn() },
  updateToastAuthState: vi.fn(),
}));
vi.mock("@/lib/analytics", () => ({ analytics: { capture: vi.fn() } }));
vi.mock("@/lib/sentry", () => ({ captureError: vi.fn(), addBreadcrumb: vi.fn() }));
// The real widget loads Cloudflare's script; this one passes the check as soon as it mounts.
vi.mock("@/components/auth/AuthTurnstile", () => ({
  AuthTurnstile: ({ onVerify }: { onVerify: (token: string) => void }) => {
    useEffect(() => onVerify("turnstile-token"), [onVerify]);
    return null;
  },
}));

import { ResetPasswordPageClient } from "../ResetPasswordPageClient";
import { AUTH_MAIL_NOT_SENT } from "@convex/lib/authMailGate";
import { PASS_REFUSED } from "@convex/lib/turnstilePass";

async function requestCode() {
  render(<ResetPasswordPageClient />);
  fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: "person@example.com" } });
  const form = screen.getByLabelText(/^Email/).closest("form")!;
  await waitFor(() => expect(form.querySelector("button[type=submit]")).not.toBeDisabled());
  fireEvent.submit(form);
  await waitFor(() => expect(signIn).toHaveBeenCalled());
}

beforeEach(() => {
  vi.clearAllMocks();
  server.signedIn = true;
  server.read = { status: "success", data: [] };
});

describe("asking for a reset code", () => {
  it("sends the security check's pass with the request", async () => {
    signIn.mockResolvedValueOnce(undefined);
    await requestCode();
    const formData = signIn.mock.calls[0]![1] as FormData;
    expect(formData.get("flow")).toBe("reset");
    expect(formData.get("turnstilePass")).toBe("one-time-pass");
  });

  it("says the check expired when the server refuses the pass, and never that a code went out", async () => {
    signIn.mockRejectedValueOnce(new Error(`[CONVEX A(auth:signIn)] Uncaught ConvexError: ${PASS_REFUSED}`));
    await requestCode();
    await waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(toastError.mock.calls[0]![0]).toMatch(/security check expired/i);
    expect(toastSuccess).not.toHaveBeenCalled();
  });

  it("reads word for word the same with an account and without one, and when the code couldn't leave", async () => {
    const masked = "[CONVEX A(auth:signIn)] [Request ID: 51c34f59011c0f6b] Server Error";
    const reads: string[] = [];
    for (const answer of [
      () => Promise.resolve({ signingIn: false }),
      () => Promise.reject(new Error(`${masked} Called by client`)),
      () => Promise.reject(new Error(`${masked} Uncaught ConvexError: ${AUTH_MAIL_NOT_SENT} Called by client`)),
    ]) {
      vi.clearAllMocks();
      signIn.mockImplementationOnce(answer);
      await requestCode();
      await screen.findByLabelText(/Reset Code/i);
      reads.push(`${document.body.textContent} | ${JSON.stringify([toastSuccess.mock.calls, toastError.mock.calls])}`);
      cleanup();
    }
    expect(new Set(reads).size).toBe(1);
    expect(reads[0]).toContain("Nothing after five minutes? Ask for another code, or write to support@permtracker.app.");
  });

  it("goes back for another code from the code step, with the address still there", async () => {
    signIn.mockResolvedValueOnce({ signingIn: false });
    await requestCode();
    fireEvent.click(await screen.findByRole("button", { name: "Ask for another code" }));
    expect((screen.getByLabelText(/^Email/) as HTMLInputElement).value).toBe("person@example.com");
    expect(screen.getByRole("button", { name: "Send reset code" })).toBeInTheDocument();
  });

  it("comes back from the code step with the browser's Back, and Forward finds the code box for the same address", async () => {
    window.history.replaceState({ __NA: true }, "", "/reset-password");
    signIn.mockResolvedValueOnce({ signingIn: false });
    await requestCode();
    const code = await screen.findByLabelText(/Reset Code/i);
    expect(document.activeElement).toBe(code);
    // Read out with the box, since the cursor goes past the sentence above it.
    expect(code).toHaveAccessibleDescription(expect.stringContaining("person@example.com"));
    window.history.back();
    fireEvent.change(await screen.findByLabelText(/^Email/), { target: { value: "someone.else@example.com" } });
    window.history.forward();
    await screen.findByLabelText(/Reset Code/i);
    expect(screen.getByText("person@example.com")).toBeInTheDocument();
    expect(signIn).toHaveBeenCalledTimes(1);
  });
});

describe("back from the email with a code", () => {
  it("keeps every character of a code pasted with a space before it", () => {
    render(<ResetPasswordPageClient />);
    fireEvent.click(screen.getByRole("button", { name: "Enter it" }));
    expect(document.activeElement).toBe(screen.getByLabelText(/^Email/));
    expect((screen.getByLabelText(/Reset Code/i) as HTMLInputElement).maxLength).toBeGreaterThan(" ABCD EFGH 2345 ".length);
  });

  it("takes the address with the code, so nobody asks again and voids the code they have", async () => {
    signIn.mockResolvedValue(undefined);
    render(<ResetPasswordPageClient />);
    fireEvent.click(screen.getByRole("button", { name: "Enter it" }));
    fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: "person@example.com" } });
    fireEvent.change(screen.getByLabelText(/Reset Code/i), { target: { value: "ABCDEFGH2345" } });
    fireEvent.change(screen.getByLabelText(/^New password/), { target: { value: "a-long-new-pass-1" } });
    fireEvent.change(screen.getByLabelText(/^Confirm password/), { target: { value: "a-long-new-pass-1" } });
    const form = screen.getByLabelText(/Reset Code/i).closest("form")!;
    await waitFor(() => expect(form.querySelector("button[type=submit]")).not.toBeDisabled());
    fireEvent.submit(form);
    await waitFor(() => expect(signIn).toHaveBeenCalledTimes(1));
    const formData = signIn.mock.calls[0]![1] as FormData;
    expect(formData.get("email")).toBe("person@example.com");
    expect(formData.get("code")).toBe("ABCDEFGH2345");
    // Never a new request, which would send a new code and void this one.
    expect(formData.get("flow")).not.toBe("reset");
  });
});

describe("once the password is changed", () => {
  /** What accountLock.stillOn answers for an account with these left on. */
  const left = (...on: string[]) => ({ status: "success", data: { on, shared: [], moreShared: 0 } });
  async function reset() {
    signIn.mockResolvedValue({ signingIn: true });
    render(<ResetPasswordPageClient />);
    fireEvent.click(screen.getByRole("button", { name: "Enter it" }));
    fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: "person@example.com" } });
    fireEvent.change(screen.getByLabelText(/Reset Code/i), { target: { value: "ABCDEFGH2345" } });
    fireEvent.change(screen.getByLabelText(/^New password/), { target: { value: "a-long-new-pass-1" } });
    fireEvent.change(screen.getByLabelText(/^Confirm password/), { target: { value: "a-long-new-pass-1" } });
    fireEvent.submit(screen.getByLabelText(/Reset Code/i).closest("form")!);
    await screen.findByRole("heading", { name: "Your password is changed" });
  }

  it("goes straight on for an account with nothing left on", async () => {
    server.read = left();
    await reset();
    await waitFor(() => expect(push).toHaveBeenCalledWith("/login"));
  });

  it("names what a new password doesn't turn off, each with its place in Settings, and waits for the person", async () => {
    server.read = left("keys", "calendars", "chat");
    await reset();
    // The heading takes the focus just after it shows.
    await waitFor(() => expect(screen.getByRole("heading", { name: "Your password is changed" })).toHaveFocus());
    const links = screen.getAllByRole("link").map((a) => [a.textContent, a.getAttribute("href")]);
    expect(links).toEqual([
      ["API keys", "/settings?tab=api-keys"],
      ["Calendar addresses", "/settings?tab=calendar-sync"],
      ["Telegram chat", "/settings?tab=notifications"],
    ]);
    expect(push).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Go to your account" }));
    expect(push).toHaveBeenCalledWith("/login");
  });

  it("lets the browser's Back leave the page from there", async () => {
    window.history.pushState({ __NA: true }, "", "/reset-password");
    server.read = left("keys");
    await reset();
    const back = vi.spyOn(window.history, "back");
    window.history.go(-1);
    await waitFor(() => expect(back).toHaveBeenCalledTimes(1));
    back.mockRestore();
    expect(screen.getByRole("heading", { name: "Your password is changed" })).toBeInTheDocument();
  });

  it("doesn't wait for ever on a sign-in that never shows", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      server.signedIn = false;
      await reset();
      expect(push).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(8_000);
      // It couldn't look, and says so; the person goes on when they're ready.
      expect(await screen.findByText(/couldn't check what a new password leaves on/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Go to your account" }));
      expect(push).toHaveBeenCalledWith("/login");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("the button in the code's email", () => {
  it("fills the code in and asks for the address and the new password", async () => {
    signIn.mockResolvedValue({ signingIn: false });
    (window as unknown as Record<string, unknown>).__ptEmailedCode = { use: "reset-code", code: "H3NB8VYC5DKW" };
    render(<ResetPasswordPageClient />);
    expect(await screen.findByLabelText("Reset code")).toHaveValue("H3NB8VYC5DKW");
    expect(signIn).not.toHaveBeenCalled();
    const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
    type("Email", "person@example.com");
    type("New password", "a-long-enough-pass-1");
    type("Confirm password", "a-long-enough-pass-1");
    fireEvent.submit(screen.getByLabelText("Reset code").closest("form")!);
    await waitFor(() => expect(signIn).toHaveBeenCalled());
    const sent = signIn.mock.calls[0]![1] as FormData;
    expect([sent.get("flow"), sent.get("code"), sent.get("email")]).toEqual(["reset-verification", "H3NB8VYC5DKW", "person@example.com"]);
  });
});
