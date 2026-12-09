import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";

import { useSinceLastLook } from "../useSinceLastLook";

vi.mock("@/lib/readerToday", () => ({ readerToday: () => "2026-12-09" }));

afterEach(() => window.localStorage.clear());

describe("the home's figures since the person last looked", () => {
  it("says nothing on a first look, then the move on the next day's look", async () => {
    const first = renderHook(() => useSinceLastLook(["IOE0912345678"], { ahead: 1245 }));
    expect(first.result.current).toEqual({});
    first.unmount();
    // The stored reading moves back a day, as if that look were yesterday's.
    const key = Object.keys(window.localStorage).find((k) => k.startsWith("pt-home-since:"))!;
    const stored = JSON.parse(window.localStorage.getItem(key)!);
    window.localStorage.setItem(key, JSON.stringify({ today: { ...stored.today, day: "2026-12-08" } }));
    const next = renderHook(() => useSinceLastLook(["IOE0912345678"], { ahead: 1200 }));
    await waitFor(() => expect(next.result.current.ahead?.words).toBe("45 fewer since Dec 8"));
  });

  it("never writes the road's numbers into the store, and keeps nothing for a sample road", () => {
    renderHook(() => useSinceLastLook(["IOE0912345678"], { ahead: 5 }));
    const all = Object.entries(window.localStorage).map(([k, v]) => k + v).join(" ");
    expect(all).not.toContain("IOE0912345678");
    window.localStorage.clear();
    renderHook(() => useSinceLastLook(null, { ahead: 5 }));
    expect(window.localStorage.length).toBe(0);
  });
});
