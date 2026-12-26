import { act, fireEvent, render, screen } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { IDLE_CLOCK_KEY } from "@/lib/auth/idleClock";
import { askToKeep } from "@/lib/auth/keepSignedIn";
import { leaveSignOutNote, signOutNote } from "@/lib/auth/signedOut";
import { AuthProvider } from "@/lib/contexts/AuthContext";

const MIN = 60_000;
const tokenFor = (session: string) => `h.${btoa(JSON.stringify({ sub: `u1|${session}` }))}.s`;
const auth = vi.hoisted(() => ({ token: null as string | null, signOut: vi.fn(async () => {}) }));

vi.mock("@convex-dev/auth/react", () => ({
  useAuthToken: () => auth.token,
  useAuthActions: () => ({ signOut: auth.signOut, signIn: vi.fn() }),
}));
const server = vi.hoisted(() => {
  process.env.NEXT_PUBLIC_KEEP_SIGNED_IN = "on";
  return { admin: false, open: true, taken: true, beat: vi.fn(async () => {}) };
});
vi.mock("convex/react", () => ({
  useMutation: () => server.beat,
  useConvexAuth: () => ({ isAuthenticated: server.taken }),
  useQuery: (query: Parameters<typeof getFunctionName>[0], args: unknown) =>
    args === "skip" ? undefined : getFunctionName(query) === "auth:isAuthenticated" ? server.open : { isAdmin: server.admin },
}));

import { SessionKeeper } from "../SessionKeeper";

const went = vi.fn();
const page = () => (
  <AuthProvider>
    <SessionKeeper />
  </AuthProvider>
);
/** Another tab did something: its write reaches this one as a storage event. */
const anotherTabActive = () => {
  localStorage.setItem(IDLE_CLOCK_KEY, String(Date.now()));
  window.dispatchEvent(new StorageEvent("storage", { key: IDLE_CLOCK_KEY }));
};
/** The computer slept: the time moved and no timer ran. */
const sleep = (ms: number) => vi.setSystemTime(Date.now() + ms);
const pass = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

describe("a signed-in tab and its session", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    went.mockReset();
    auth.signOut.mockClear();
    auth.token = tokenFor("s1");
    vi.stubGlobal("location", { pathname: "/calendar", search: "", hash: "", assign: went, reload: vi.fn() });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("warns at 28 minutes and signs out at 30, saying why and coming back to the page", async () => {
    render(page());
    await pass(28 * MIN - 1000);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await pass(2000);
    expect(screen.getByRole("alertdialog")).toHaveTextContent("Still there?");
    expect(auth.signOut).not.toHaveBeenCalled();
    await pass(2 * MIN);
    expect(auth.signOut).toHaveBeenCalledTimes(1);
    expect(went).toHaveBeenCalledExactlyOnceWith("/login?out=idle&next=%2Fcalendar");
  });

  describe("the app opened again after it was closed", () => {
    /** The tab closed, and the app opened that much later in the same browser. */
    const openedAfter = async (ms: number) => {
      const { unmount } = render(page());
      await pass(1000);
      unmount();
      sleep(ms);
      render(page());
      await pass(100);
    };

    it("signs out once 30 minutes have passed with nobody here, saying why and coming back to the page", async () => {
      await openedAfter(5 * 60 * MIN);
      expect(auth.signOut).toHaveBeenCalledTimes(1);
      expect(went).toHaveBeenCalledExactlyOnceWith("/login?out=idle&next=%2Fcalendar");
      // A mouse moved meanwhile doesn't bring it back.
      await act(async () => void fireEvent.pointerMove(window));
      expect(went).toHaveBeenCalledTimes(1);
    });

    it("opens before that, with 30 minutes from the opening", async () => {
      await openedAfter(29 * MIN);
      await pass(27 * MIN);
      expect(auth.signOut).not.toHaveBeenCalled();
      expect(screen.queryByRole("alertdialog")).toBeNull();
    });

    it("opens for a new sign-in, however long ago the last one was here", async () => {
      const { unmount } = render(page());
      unmount();
      sleep(5 * 60 * MIN);
      auth.token = tokenFor("s2");
      render(page());
      await pass(27 * MIN);
      expect(auth.signOut).not.toHaveBeenCalled();
    });

    it("opens where only the time was kept, as every browser is on the day this starts", async () => {
      localStorage.setItem(IDLE_CLOCK_KEY, String(Date.now() - 5 * 60 * MIN));
      render(page());
      await pass(100);
      expect(auth.signOut).not.toHaveBeenCalled();
    });

    it("opens on a device asked to stay signed in, and never for the admin account", async () => {
      server.admin = false;
      askToKeep(true);
      await openedAfter(5 * 60 * MIN);
      expect(auth.signOut).not.toHaveBeenCalled();
      server.admin = true;
      sleep(5 * 60 * MIN);
      render(page());
      await pass(100);
      expect(auth.signOut).toHaveBeenCalledTimes(1);
      server.admin = false;
    });
  });

  describe("a device asked to stay signed in", () => {
    beforeEach(() => {
      server.admin = false;
      server.beat.mockClear();
      askToKeep(true);
    });

    it("never warns or signs out, and says the account is in use only while someone uses it", async () => {
      render(page());
      await pass(60 * MIN);
      const beats = server.beat.mock.calls.length;
      await pass(24 * 60 * MIN);
      expect(screen.queryByRole("alertdialog")).toBeNull();
      expect(auth.signOut).not.toHaveBeenCalled();
      expect(server.beat).toHaveBeenCalledTimes(beats);
      await act(async () => void fireEvent.pointerDown(window));
      await pass(5 * MIN);
      expect(server.beat).toHaveBeenCalledTimes(beats + 1);
    });

    it("counts the 30 minutes for the admin account all the same", async () => {
      server.admin = true;
      render(page());
      await pass(30 * MIN);
      expect(auth.signOut).toHaveBeenCalledTimes(1);
    });

    it("is one session's: the next person to sign in here has 30 minutes", async () => {
      const { unmount } = render(page());
      unmount();
      auth.token = tokenFor("s2");
      render(page());
      await pass(30 * MIN);
      expect(auth.signOut).toHaveBeenCalledTimes(1);
    });
  });

  it("closes the warning when another tab is in use, or Stay was pressed there", async () => {
    render(page());
    await pass(28 * MIN + 5000);
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    await act(async () => anotherTabActive());
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await pass(27 * MIN);
    expect(auth.signOut).not.toHaveBeenCalled();
  });

  it("keeps the warning through a nudged mouse, and Stay signed in starts the 30 minutes again", async () => {
    render(page());
    await pass(28 * MIN + 5000);
    await act(async () => void fireEvent.pointerMove(window));
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Stay signed in" })));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await pass(27 * MIN);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(auth.signOut).not.toHaveBeenCalled();
  });

  it("never freezes: a warning the computer slept through ends the session on waking, once", async () => {
    render(page());
    await pass(28 * MIN + 5000);
    sleep(10 * MIN);
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await pass(100);
    expect(auth.signOut).toHaveBeenCalledTimes(1);
    expect(went).toHaveBeenCalledTimes(1);
  });

  it("doesn't end a newer session from a tab that slept while another was in use", async () => {
    render(page());
    sleep(5 * 60 * MIN);
    localStorage.setItem(IDLE_CLOCK_KEY, String(Date.now() - MIN));
    await act(async () => void window.dispatchEvent(new Event("focus")));
    expect(auth.signOut).not.toHaveBeenCalled();
  });

  it("goes to sign-in with the reason when the session ended somewhere else", async () => {
    const { rerender } = render(page());
    leaveSignOutNote({ why: "chosen", at: Date.now(), session: "s1", tries: 1 });
    auth.token = null;
    await act(async () => rerender(page()));
    expect(auth.signOut).not.toHaveBeenCalled();
    expect(went).toHaveBeenCalledExactlyOnceWith("/login?out=elsewhere&next=%2Fcalendar");
  });

  describe("a session ended on another device", () => {
    const reload = vi.fn();
    const ask = vi.fn<(address: string, init: RequestInit) => Promise<Response>>();
    const says = (body: unknown, status = 200) => ask.mockImplementationOnce(async () => new Response(JSON.stringify(body), { status }));
    beforeEach(() => {
      server.open = false;
      sessionStorage.clear();
      reload.mockReset();
      ask.mockReset();
      vi.stubGlobal("fetch", ask);
      vi.stubGlobal("location", { pathname: "/cases/c1", search: "", hash: "", assign: went, reload });
    });
    afterEach(() => {
      server.open = true;
      server.taken = true;
    });

    it("goes to sign-in, saying so and coming back to the page, once our server says it's over", async () => {
      says({ tokens: null });
      render(page());
      await pass(100);
      expect(JSON.parse(String(ask.mock.calls[0]![1].body))).toEqual({ action: "auth:signIn", args: { refreshToken: "dummy" } });
      expect(went).toHaveBeenCalledExactlyOnceWith("/login?out=ended&next=%2Fcases%2Fc1");
      await pass(60_000);
      expect(ask).toHaveBeenCalledTimes(1);
      expect(went).toHaveBeenCalledTimes(1);
    });

    it("signs nobody out on an answer that couldn't be had, and asks again", async () => {
      says({ error: "down" }, 502);
      ask.mockRejectedValueOnce(new TypeError("Failed to fetch"));
      says({ tokens: null });
      render(page());
      await pass(9000);
      expect(went).not.toHaveBeenCalled();
      expect(reload).not.toHaveBeenCalled();
      await pass(2000);
      expect(went).toHaveBeenCalledTimes(1);
    });

    it("leaves a newer session alone: its token arrives, or the page loads again", async () => {
      ask.mockImplementation(async () => new Response(JSON.stringify({ tokens: { token: "t", refreshToken: "dummy" } })));
      const { rerender } = render(page());
      await pass(1000);
      server.open = true;
      auth.token = tokenFor("s2");
      await act(async () => rerender(page()));
      await pass(10_000);
      expect(reload).not.toHaveBeenCalled();
      server.open = false;
      await act(async () => rerender(page()));
      await pass(6000);
      expect(reload).toHaveBeenCalledTimes(1);
      expect(went).not.toHaveBeenCalled();
    });

    it("asks nothing before the database has taken the token, or while signing out here", async () => {
      server.taken = false;
      const { unmount } = render(page());
      await pass(1000);
      unmount();
      server.taken = true;
      expect(ask).not.toHaveBeenCalled();
      says({ tokens: null });
      leaveSignOutNote({ why: "chosen", at: Date.now(), session: "s1", tries: 1 });
      render(page());
      await pass(100);
      expect(went).toHaveBeenCalledExactlyOnceWith("/login?out=chosen");
    });
  });

  it("finishes a sign-out that had no connection, and never one of another session", async () => {
    leaveSignOutNote({ why: "chosen", at: Date.now(), session: "s1", tries: 1 });
    render(page());
    await pass(100);
    expect(auth.signOut).toHaveBeenCalledTimes(1);
    expect(went).toHaveBeenCalledExactlyOnceWith("/login?out=chosen");
    expect(signOutNote()?.tries).toBe(2);
  });

  it("leaves a new sign-in alone, and stops trying after three", async () => {
    leaveSignOutNote({ why: "idle", at: Date.now(), session: "older", tries: 1 });
    const { unmount } = render(page());
    await pass(100);
    expect(auth.signOut).not.toHaveBeenCalled();
    unmount();
    leaveSignOutNote({ why: "idle", at: Date.now(), session: "s1", tries: 3 });
    render(page());
    await pass(100);
    expect(auth.signOut).not.toHaveBeenCalled();
    expect(signOutNote()).toBeNull();
  });
});
