/** "Sign out" takes the account's notifications out of this browser and says so; running out of time never does. */
import { act, renderHook } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const server = vi.hoisted(() => ({ calls: [] as string[], stopPush: vi.fn(), here: vi.fn() }));
vi.mock("@convex-dev/auth/react", () => ({
  useAuthToken: () => null,
  useAuthActions: () => ({ signOut: async () => void server.calls.push("signOut") }),
}));
vi.mock("convex/react", () => ({
  useMutation: (ref: Parameters<typeof getFunctionName>[0]) => (args: unknown) => {
    server.calls.push(getFunctionName(ref));
    return server.stopPush(args);
  },
}));
vi.mock("@/lib/pushSubscription", () => ({ pushAddressHere: server.here }));
vi.mock("@/lib/contexts/AuthContext", () => ({ useAuthContext: () => ({ beginSignOut: vi.fn() }) }));

import { signedOutReason, signedOutText } from "@/lib/auth/signedOut";
import { useLeave } from "../useLeave";

const ENDPOINT = "https://fcm.googleapis.com/fcm/send/here";
const went = vi.fn();
/** Pressed, and four seconds later: nobody waits longer than that for their notifications to stop. */
const leave = async (why: "chosen" | "idle" | "deleted") => {
  went.mockClear();
  const { result } = renderHook(() => useLeave(went));
  await act(async () => {
    void result.current(why);
    await vi.advanceTimersByTimeAsync(4_000);
  });
  return went.mock.lastCall?.[0] as string;
};

describe("leaving the account in a browser that gets its notifications", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    server.calls = [];
    server.stopPush.mockReset().mockResolvedValue(true);
    server.here.mockReset().mockResolvedValue(ENDPOINT);
    went.mockReset();
  });
  afterEach(() => vi.useRealTimers());

  it("stops them before the session ends, and the sign-in page says so", async () => {
    const address = await leave("chosen");
    expect(server.calls).toEqual(["pushSubscriptions:leaveBrowser", "signOut"]);
    expect(server.stopPush).toHaveBeenCalledExactlyOnceWith({ endpoint: ENDPOINT });
    expect(signedOutText(signedOutReason(address.slice(address.indexOf("?")))!)).toMatch(/notifications.*Email alerts go on as before\.$/);
  });

  it("says only that they're signed out when the notifications go somewhere else, or this browser has none", async () => {
    server.stopPush.mockResolvedValue(false);
    expect(await leave("chosen")).toBe("/login?out=chosen");
    server.here.mockResolvedValue(null);
    server.calls = [];
    expect(await leave("chosen")).toBe("/login?out=chosen");
    expect(server.calls).toEqual(["signOut"]);
  });

  it("signs out all the same when the server refuses, never answers, or the browser can't say", async () => {
    server.stopPush.mockRejectedValue(new Error("not deployed yet"));
    expect(await leave("chosen")).toBe("/login?out=chosen");
    server.stopPush.mockReturnValue(new Promise(() => {}));
    expect(await leave("chosen")).toBe("/login?out=chosen");
    server.here.mockReturnValue(new Promise(() => {}));
    expect(await leave("chosen")).toBe("/login?out=chosen");
    expect(server.calls.filter((c) => c === "signOut")).toHaveLength(3);
  });

  it("changes nothing when time ran out or the account was deleted", async () => {
    expect(await leave("idle")).toContain("out=idle");
    expect(await leave("deleted")).toBe("/login?out=deleted");
    expect(server.here).not.toHaveBeenCalled();
    expect(server.calls).toEqual(["signOut", "signOut"]);
  });
});
