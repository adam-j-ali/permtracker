/**
 * Google sign-in in its own window: what the page behind it does with each message, that a stranger's message does
 * nothing, and that it ends where the redirect would have.
 */
import { readFileSync } from "node:fs";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { signIn, toastError } = vi.hoisted(() => ({ signIn: vi.fn(), toastError: vi.fn() }));
vi.mock("@convex-dev/auth/react", () => ({ useAuthActions: () => ({ signIn }) }));
vi.mock("@/lib/toast", () => ({ toast: { error: toastError } }));

import { GOOGLE_UNFINISHED_TEXT } from "@/lib/auth/googleAttempt";
import { useGoogleSignIn } from "../useGoogleSignIn";

const GOOGLE = "https://example.convex.site/api/auth/signin/google?code=abc";
const HERE = window.location.origin;

class Channel {
  static open: Channel[] = [];
  onmessage: ((e: { origin: string; data: unknown }) => void) | null = null;
  sent: unknown[] = [];
  closed = false;
  constructor(readonly name: string) {
    Channel.open.push(this);
  }
  postMessage(data: unknown) {
    this.sent.push(data);
  }
  close() {
    this.closed = true;
  }
}

let popup: { closed: boolean; close: ReturnType<typeof vi.fn>; focus: () => void; document: Document; location: { href: string } };
const fetchMock = vi.fn();
const answer = (body: unknown, status = 200) => fetchMock.mockResolvedValue({ status, json: async () => body });
const say = (data: unknown, origin = HERE) => act(() => Channel.open.at(-1)!.onmessage?.({ origin, data }));

beforeEach(() => {
  vi.useFakeTimers();
  Channel.open = [];
  popup = {
    closed: false,
    close: vi.fn(() => (popup.closed = true)),
    focus: () => {},
    document: document.implementation.createHTMLDocument(),
    location: { href: "about:blank" },
  };
  vi.stubEnv("NEXT_PUBLIC_GOOGLE_WINDOW", "on");
  vi.stubGlobal("BroadcastChannel", Channel);
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("pointer: fine") }));
  vi.stubGlobal("screen", { availWidth: 1440 });
  vi.spyOn(window, "open").mockImplementation(() => popup as unknown as Window);
  signIn.mockReset().mockResolvedValue({ signingIn: false });
  toastError.mockReset();
  fetchMock.mockReset();
  answer({ redirect: GOOGLE });
  window.sessionStorage.clear();
  window.history.replaceState({}, "", "/login?calc=2026-01-15");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.history.replaceState({}, "", "/");
});

async function started(kind: "login" | "signup" = "login") {
  const go = vi.fn();
  const hook = renderHook(() => useGoogleSignIn(kind, go));
  await act(() => hook.result.current.start());
  return { ...hook, go };
}

describe("Google in its own window", () => {
  it("opens in the click, goes to the library's address, and carries no return address with it", async () => {
    const { result, go } = await started();
    expect(popup.location.href).toBe(GOOGLE);
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({
      action: "auth:signIn",
      args: { provider: "google", params: { redirectTo: "/api/google/window" } },
    });
    expect(result.current.waiting).toBe(true);
    expect(signIn).not.toHaveBeenCalled();
    expect(go).not.toHaveBeenCalled();
  });

  it("goes on where the redirect would have, the calculator's dates and a return address included", async () => {
    const first = await started();
    say({ kind: "ended", outcome: "done" });
    expect(first.go).toHaveBeenCalledExactlyOnceWith("/cases/new?calc=2026-01-15");
    expect(Channel.open[0]!.sent).toEqual([{ kind: "heard" }]);
    expect(popup.close).toHaveBeenCalled();
    first.unmount();

    popup.closed = false;
    window.history.replaceState({}, "", "/signup?next=%2Fsettings%3Ftab%3Dprofile");
    const second = await started("signup");
    say({ kind: "ended", outcome: "done" });
    expect(second.go).toHaveBeenCalledExactlyOnceWith("/settings?tab=profile");
  });

  it("sends a locked account to the sign-in page's words", async () => {
    const { go } = await started("signup");
    say({ kind: "ended", outcome: "locked" });
    expect(go).toHaveBeenCalledExactlyOnceWith("/login?locked=1");
  });

  it("says Google didn't finish, and stays on the page", async () => {
    const { go, result } = await started();
    say({ kind: "ended", outcome: "unfinished" });
    expect(toastError).toHaveBeenCalledExactlyOnceWith(GOOGLE_UNFINISHED_TEXT);
    expect(go).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({ waiting: false, connecting: false });
  });

  it("ignores another origin's message and anything it doesn't know", async () => {
    const { go, result } = await started();
    say({ kind: "ended", outcome: "done" }, "https://elsewhere.example");
    for (const data of [null, "done", {}, { kind: "heard" }, { outcome: "done" }, { kind: "ended", outcome: "https://elsewhere.example" }]) say(data);
    expect(go).not.toHaveBeenCalled();
    expect(toastError).not.toHaveBeenCalled();
    expect(Channel.open[0]!.sent).toEqual([]);
    expect(result.current.waiting).toBe(true);
  });

  it("a window that looks closed stops the wait once the page has focus, and a sign-in that still finishes is heard", async () => {
    // Safari's engine calls Google's window closed a second after it loads, while the person is still in it.
    const focused = vi.spyOn(document, "hasFocus").mockReturnValue(false);
    const { go, result } = await started();
    popup.closed = true;
    act(() => vi.advanceTimersByTime(5000));
    expect(result.current.waiting).toBe(true);
    focused.mockReturnValue(true);
    act(() => vi.advanceTimersByTime(600));
    expect(result.current.waiting).toBe(false);
    say({ kind: "ended", outcome: "done" });
    expect(go).toHaveBeenCalledOnce();
  });

  it("a second press listens once, in the same window", async () => {
    const { result, go } = await started();
    await act(() => result.current.start());
    expect(popup.close).not.toHaveBeenCalled();
    expect(Channel.open.map((c) => c.closed)).toEqual([true, false]);
    say({ kind: "ended", outcome: "done" });
    expect(go).toHaveBeenCalledOnce();
  });

  it("leaving the page stops listening and closes the window", async () => {
    const { unmount } = await started();
    unmount();
    expect(Channel.open[0]!.closed).toBe(true);
    expect(popup.close).toHaveBeenCalled();
  });
});

it("opens the window while the switch is off on the trial address, and on no other", async () => {
  vi.stubEnv("NEXT_PUBLIC_GOOGLE_WINDOW", "");
  window.history.replaceState({}, "", "/login?google=window");
  const { unmount } = await started();
  expect(window.open).toHaveBeenCalled();
  expect(signIn).not.toHaveBeenCalled();
  unmount();
  vi.mocked(window.open).mockClear();
  window.history.replaceState({}, "", "/login?google=1");
  await started();
  expect(window.open).not.toHaveBeenCalled();
});

describe("the redirect is used", () => {
  const redirected = () => {
    expect(signIn).toHaveBeenCalledExactlyOnceWith("google", { redirectTo: "/cases/new?calc=2026-01-15" });
    expect(window.sessionStorage.getItem("pt-google-started")).not.toBeNull();
  };

  it("when the switch is off, on a phone, in the installed app, and for a blocked window", async () => {
    const cases: Array<() => void> = [
      () => vi.stubEnv("NEXT_PUBLIC_GOOGLE_WINDOW", ""),
      () => vi.stubGlobal("matchMedia", () => ({ matches: false })),
      () => vi.stubGlobal("matchMedia", () => ({ matches: true })),
      () => vi.mocked(window.open).mockImplementation(() => null),
    ];
    for (const set of cases) {
      vi.stubEnv("NEXT_PUBLIC_GOOGLE_WINDOW", "on");
      signIn.mockClear();
      window.sessionStorage.clear();
      set();
      const { unmount } = await started();
      redirected();
      unmount();
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("when the person asks for this tab, and when the answer holds no address", async () => {
    const { result } = await started();
    await act(() => result.current.start({ here: true }));
    expect(popup.close).toHaveBeenCalled();
    redirected();

    signIn.mockClear();
    popup.closed = false;
    answer({ started: true });
    await started();
    redirected();
  });

  it("but never after a refusal: the page gets the server's words and the window closes", async () => {
    answer({ error: "Too many requests from your IP." }, 429);
    const { result } = renderHook(() => useGoogleSignIn("login", vi.fn()));
    await act(async () => {
      await expect(result.current.start()).rejects.toThrow("Too many requests from your IP.");
    });
    expect(popup.close).toHaveBeenCalled();
    expect(signIn).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({ waiting: false, connecting: false });
  });
});

it("asks for Google's address as the installed library's own client does", () => {
  const read = (p: string) => readFileSync(`node_modules/@convex-dev/auth/dist/${p}`, "utf8");
  expect(read("react/client.js")).toMatch(/authenticatedCall\("auth:signIn", \{ provider, params, verifier \}\)/);
  expect(read("nextjs/client.js")).toMatch(/const params = \{ action, args \};\s*const response = await fetch\(apiRoute \?\? "\/api\/auth", \{\s*body: JSON\.stringify\(params\),\s*method: "POST"/);
  expect(read("nextjs/server/proxy.js")).toMatch(/jsonResponse\(\{ redirect \}\)/);
});
