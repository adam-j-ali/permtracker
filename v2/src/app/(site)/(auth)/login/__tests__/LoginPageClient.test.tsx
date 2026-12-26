import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

/**
 * The two answers on the sign-in page a fault would turn into someone locked out, or let past a lock: a locked account
 * is told so once its password is sent, and the tenth refusal in a row says there's a wait, since the server then refuses the right password in the words it uses for a wrong one.
 */

const { signIn, push, toastSuccess, toastError, search, held, sendOn, refusal } = vi.hoisted(() => ({
  refusal: { refused: false, key: null as string | null },
  search: { value: "" },
  held: { token: null as string | null },
  sendOn: vi.fn(),
  signIn: vi.fn(),
  push: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}));
vi.hoisted(() => {
  process.env.NEXT_PUBLIC_KEEP_SIGNED_IN = "on";
});

vi.mock("@convex-dev/auth/react", () => ({ useAuthActions: () => ({ signIn }), useAuthToken: () => held.token }));
vi.mock("@/lib/auth/sendOn", async (real) => ({ ...(await real<typeof import("@/lib/auth/sendOn")>()), sendOn }));
vi.mock("convex/react", () => ({
  useMutation: () => vi.fn().mockResolvedValue(null),
  useQuery_experimental: ({ args }: { args: { key: string } | "skip" }) => {
    refusal.key = args === "skip" ? null : args.key;
    return refusal.key ? { status: "success", data: refusal.refused } : { status: "pending" };
  },
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  usePathname: () => "/login",
  useSearchParams: () => new URLSearchParams(search.value),
}));
vi.mock("@/lib/navigationProgress", () => ({ pushWithProgress: push }));
vi.mock("@/lib/contexts/AuthContext", () => ({ useAuthContext: () => ({ completeSignOut: vi.fn() }) }));
vi.mock("@/lib/toast", () => ({
  toast: { success: toastSuccess, error: toastError, info: vi.fn(), warning: vi.fn() },
  updateToastAuthState: vi.fn(),
}));
vi.mock("@/lib/analytics", () => ({ analytics: { capture: vi.fn() }, analyticsOffHere: () => true }));
vi.mock("@/lib/ga4Counts", () => ({ countNewAccount: vi.fn() }));
vi.mock("@/lib/sentry", () => ({ captureError: vi.fn(), captureMessage: vi.fn(), addBreadcrumb: vi.fn() }));

import { REFUSED_BEFORE_WAIT, REPEATED_REFUSALS_TEXT } from "@/lib/auth/rateLimitText";
import { AUTH_MAIL_NOT_SENT, AUTH_MAIL_REFUSED } from "@convex/lib/authMailGate";
import { ACCOUNT_LOCKED_TEXT } from "@convex/lib/suspension";
import { answerCodeTab } from "@/lib/auth/codeTabs";
import { idleTimeLeft, startIdleClock } from "@/lib/auth/idleClock";
import { noteSignInPress } from "@/lib/auth/signInFrom";
import { LoginPageClient } from "../LoginPageClient";

const REFUSED = new Error("[Request ID: 1] Server Error");

async function trySignIn(email: string) {
  fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: email } });
  fireEvent.change(document.querySelector("#password")!, { target: { value: "a-long-enough-pass-1" } });
  const button = screen.getByRole("button", { name: "Sign in" });
  const said = toastError.mock.calls.length + push.mock.calls.length;
  fireEvent.submit(button.closest("form")!);
  await waitFor(() => expect(toastError.mock.calls.length + push.mock.calls.length).toBe(said + 1));
  await waitFor(() => expect(screen.getByRole("button", { name: "Sign in" })).not.toBeDisabled());
}
const lastSaid = () => toastError.mock.calls.at(-1)?.[0] as string;

beforeEach(() => {
  vi.clearAllMocks();
  search.value = "";
  held.token = null;
  refusal.refused = false;
  sessionStorage.clear();
  localStorage.clear();
});

describe("a browser that still holds a session", () => {
  const tokenFor = (session: string) => `h.${btoa(JSON.stringify({ sub: `user|${session}` }))}.s`;

  it("is sent on once, and finds the form when the server sends it back", () => {
    search.value = "next=%2Fdashboard";
    held.token = tokenFor("ended");
    render(<LoginPageClient />).unmount();
    expect(sendOn).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 3; i += 1) render(<LoginPageClient />).unmount();
    expect(sendOn).toHaveBeenCalledTimes(1);
    // A new sign-in in another tab is a new session, so it is sent on.
    held.token = tokenFor("new");
    render(<LoginPageClient />);
    expect(sendOn).toHaveBeenCalledTimes(2);
  });
});

describe("a locked account", () => {
  // Nothing is asked about the address first: whoever typed it would learn it has an account, and that it's locked.
  it("is told so by the server's answer to its password, with the address to write to", async () => {
    signIn.mockRejectedValue(new Error(`ConvexError: ${ACCOUNT_LOCKED_TEXT}`));
    render(<LoginPageClient />);
    await trySignIn("locked@example.com");
    expect(signIn).toHaveBeenCalledTimes(1);
    expect(lastSaid()).toMatch(/^This account is locked\. Write to support@permtracker\.app/);
    expect(push).not.toHaveBeenCalled();
  });

  it("sent back from Google finds it said on the page, and not that Google didn't finish", () => {
    search.value = "locked=1";
    sessionStorage.setItem("pt-google-started", String(Date.now()));
    render(<LoginPageClient />);
    expect(screen.getByRole("alert")).toHaveTextContent(ACCOUNT_LOCKED_TEXT);
    expect(toastError).not.toHaveBeenCalled();
  });
});

describe("refused again and again", () => {
  it("says there's a wait from the tenth refusal in a row, in any casing, and starts again for another address", async () => {
    signIn.mockRejectedValue(REFUSED);
    render(<LoginPageClient />);
    for (let i = 1; i < REFUSED_BEFORE_WAIT; i += 1) await trySignIn("person@example.com");
    expect(lastSaid()).toMatch(/^Invalid email or password/);
    await trySignIn("Person@Example.com");
    expect(lastSaid()).toBe(REPEATED_REFUSALS_TEXT);
    await trySignIn("someone.else@example.com");
    expect(lastSaid()).toMatch(/^Invalid email or password/);
  });
});

describe("a code email that didn't leave", () => {
  it("is said as that, never as a wrong password", async () => {
    signIn.mockRejectedValue(new Error(`[CONVEX A(auth:signIn)] [Request ID: 1] Server Error Uncaught ConvexError: ${AUTH_MAIL_NOT_SENT} Called by client`));
    render(<LoginPageClient />);
    await trySignIn("person@example.com");
    expect(lastSaid()).toBe(AUTH_MAIL_NOT_SENT);
  });
});

describe("the 30 minutes", () => {
  it("start with the sign-in, whatever the last visit left", async () => {
    startIdleClock(Date.now() - 60 * 60_000);
    let done = () => {};
    signIn.mockReturnValue(new Promise((resolve) => (done = () => resolve({ signingIn: true }))));
    const { rerender } = render(<LoginPageClient />);
    fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: "person@example.com" } });
    fireEvent.change(document.querySelector("#password")!, { target: { value: "a-long-enough-pass-1" } });
    fireEvent.submit(screen.getByRole("button", { name: "Sign in" }).closest("form")!);
    await waitFor(() => expect(signIn).toHaveBeenCalled());
    expect(idleTimeLeft(Date.now())).toBeLessThan(0);
    held.token = `h.${btoa(JSON.stringify({ sub: "user|fresh" }))}.s`;
    rerender(<LoginPageClient />);
    expect(idleTimeLeft(Date.now())).toBeGreaterThan(29 * 60_000);
    done();
    await waitFor(() => expect(push).toHaveBeenCalled());
  });
});

describe("a code its address refused", () => {
  it("is said on the code step, with the way back to the email box and an empty password", async () => {
    signIn.mockResolvedValue({ signingIn: false });
    refusal.refused = true;
    render(<LoginPageClient />);
    fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: "person@exmaple.com" } });
    fireEvent.change(document.querySelector("#password")!, { target: { value: "a-long-enough-pass-1" } });
    fireEvent.submit(screen.getByRole("button", { name: "Sign in" }).closest("form")!);
    expect((await screen.findByRole("alert")).textContent).toBe(
      "We couldn't deliver the code to person@exmaple.com. Check the spelling, or use another address.",
    );
    expect(refusal.key).toBe((signIn.mock.calls[0]![1] as FormData).get("codeKey"));

    fireEvent.click(screen.getByRole("button", { name: "Change the address" }));
    expect(screen.getByLabelText<HTMLInputElement>(/^Email/).value).toBe("person@exmaple.com");
    expect(document.activeElement).toBe(screen.getByLabelText(/^Email/));
    expect(document.querySelector<HTMLInputElement>("#password")!.value).toBe("");
    expect(refusal.key).toBeNull();
  });
});

describe("Back from the code step", () => {
  it("returns to the form, and Forward to the code of the address it went to", async () => {
    window.history.replaceState({ __NA: true }, "", "/login");
    signIn.mockResolvedValue({ signingIn: false });
    render(<LoginPageClient />);
    fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: "person@example.com" } });
    fireEvent.change(document.querySelector("#password")!, { target: { value: "a-long-enough-pass-1" } });
    fireEvent.submit(screen.getByRole("button", { name: "Sign in" }).closest("form")!);
    const code = await screen.findByLabelText(/^Verification code/i);
    expect(document.activeElement).toBe(code);
    // Read out with the box, since the cursor goes past the sentence above it.
    expect(code).toHaveAccessibleDescription(expect.stringContaining("person@example.com"));
    window.history.back();
    fireEvent.change(await screen.findByLabelText(/^Email/), { target: { value: "someone.else@example.com" } });
    window.history.forward();
    await screen.findByLabelText(/^Verification code/i);
    expect(screen.getByText("person@example.com")).toBeInTheDocument();
    expect(document.querySelector<HTMLInputElement>('input[type="hidden"][name="email"]')!.value).toBe("person@example.com");
    expect(signIn).toHaveBeenCalledTimes(1);
  });
});

describe("another code", () => {
  it("is sent with the address and password already typed, and empties the box for it", async () => {
    signIn.mockResolvedValue({ signingIn: false });
    render(<LoginPageClient />);
    fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: "person@example.com" } });
    fireEvent.change(document.querySelector("#password")!, { target: { value: "a-long-enough-pass-1" } });
    fireEvent.submit(screen.getByRole("button", { name: "Sign in" }).closest("form")!);
    const code = await screen.findByLabelText<HTMLInputElement>(/^Verification code/i);
    fireEvent.change(code, { target: { value: "OLDCODE" } });
    code.blur();
    fireEvent.click(screen.getByRole("button", { name: "Ask for another code" }));
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith("Another code is on its way. Only the newest one works."));
    const [first, second] = signIn.mock.calls.map((c) => Object.fromEntries(c[1] as FormData)) as Record<string, string>[];
    expect(second).toEqual({ ...first, codeKey: expect.stringMatching(/^[0-9a-f]{64}$/) });
    expect(second!.codeKey).not.toBe(first!.codeKey);
    expect(code.value).toBe("");
    expect(document.activeElement).toBe(code);

    // Refused by the hour's limit: said as that, and what's typed stays.
    fireEvent.change(code, { target: { value: "ABCD" } });
    signIn.mockRejectedValueOnce(new Error(`[Request ID: 1] Server Error Uncaught ConvexError: ${AUTH_MAIL_REFUSED} Called by client`));
    fireEvent.click(screen.getByRole("button", { name: "Ask for another code" }));
    await waitFor(() => expect(lastSaid()).toBe(AUTH_MAIL_REFUSED));
    expect(code.value).toBe("ABCD");
  });
});

describe("coming from a public page", () => {
  it("ends on the page Sign in was pressed on, with the address an alert form used filled in", async () => {
    signIn.mockResolvedValue({ signingIn: true });
    window.history.replaceState({}, "", "/visa-bulletin");
    document.body.innerHTML = '<a href="/login">Sign in</a>';
    document.addEventListener("click", noteSignInPress, true);
    document.querySelector("a")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    document.removeEventListener("click", noteSignInPress, true);
    window.history.replaceState({}, "", "/login");
    sessionStorage.setItem("pt:signup-email", "follower@example.com");

    render(<LoginPageClient />);
    await waitFor(() => expect((screen.getByLabelText(/^Email/) as HTMLInputElement).value).toBe("follower@example.com"));
    expect(sessionStorage.getItem("pt:signup-email")).toBeNull();
    expect(window.location.search).toBe("?next=%2Fvisa-bulletin");
    await trySignIn("follower@example.com");
    expect(push).toHaveBeenCalledWith(expect.anything(), "/visa-bulletin");
    window.history.replaceState({}, "", "/");
  });
});

describe("the button in a code's email", () => {
  const openWithCode = () => {
    (window as unknown as Record<string, unknown>).__ptEmailedCode = { use: "code", code: "K7MP4XWQ9RTH" };
    render(<LoginPageClient />);
    return screen.findByLabelText("Verification code");
  };

  it("fills the code in, asks for the address and the password with it, and sends nothing until it's pressed", async () => {
    signIn.mockResolvedValue({ signingIn: true });
    expect(await openWithCode()).toHaveValue("K7MP4XWQ9RTH");
    const email = await screen.findByLabelText("Email");
    expect(email).toHaveValue("");
    expect(signIn).not.toHaveBeenCalled();
    fireEvent.change(email, { target: { value: "person@example.com" } });
    const password = document.querySelector<HTMLInputElement>("#linkPassword")!;
    expect(password.required).toBe(true);
    fireEvent.change(password, { target: { value: "the-sign-ups-own" } });
    fireEvent.submit(email.closest("form")!);
    await waitFor(() => expect(push).toHaveBeenCalled());
    const sent = signIn.mock.calls[0]![1] as FormData;
    expect(Object.fromEntries(sent)).toEqual({ flow: "email-verification", code: "K7MP4XWQ9RTH", email: "person@example.com", password: "the-sign-ups-own" });
  });

  it("takes the address, and the page to go on to, from the tab that asked for the code", async () => {
    signIn.mockResolvedValue({ signingIn: true });
    const stop = answerCodeTab("code", () => ({ email: "waiting@example.com", page: "signup", onward: "/cases" }), () => {});
    const code = await openWithCode();
    await screen.findByText("waiting@example.com");
    expect(document.querySelector("#linkPassword")).toBeNull();
    fireEvent.submit(code.closest("form")!);
    await waitFor(() => expect(push).toHaveBeenCalledWith(expect.anything(), "/cases"));
    expect((signIn.mock.calls[0]![1] as FormData).get("email")).toBe("waiting@example.com");
    stop();
  });

  it("goes back to the form for another code, since that takes the password", async () => {
    await openWithCode();
    fireEvent.click(screen.getByRole("button", { name: "Ask for another code" }));
    expect(await screen.findByRole("button", { name: "Sign in" })).toBeInTheDocument();
    expect(signIn).not.toHaveBeenCalled();
  });
});
