/**
 * The browser's note of its first visit goes to one account, once: a second account made in the same browser is given
 * nothing, and a save that failed is tried again on the next load.
 */
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Doc } from "@convex/_generated/dataModel";

const saveVisit = vi.hoisted(() => vi.fn());
vi.mock("convex/react", () => ({ useMutation: () => saveVisit }));

import { useKeepFoundUs } from "../useKeepFoundUs";
import { FOUND_US_KEY, noteVisit, visitRecord } from "@/lib/foundUs";

const account = () => ({ createdAt: Date.now() }) as Doc<"userProfiles">;
const LANDING = { path: "/signup", search: "", referrer: "https://www.google.com/" };

const signIn = () => renderHook(() => useKeepFoundUs(account(), false, true));

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  noteVisit("2026-12-12", LANDING);
});

describe("sending the note to the account", () => {
  it("forgets it once saved, and a second account in the same browser gets nothing", async () => {
    saveVisit.mockResolvedValue(null);
    signIn();
    await waitFor(() => expect(visitRecord()).toBeNull());
    expect(window.localStorage.getItem(FOUND_US_KEY)).toBe('{"sent":true}');

    noteVisit("2026-12-20", LANDING);
    signIn();
    expect(visitRecord()).toBeNull();
    expect(saveVisit).toHaveBeenCalledTimes(1);
  });

  it("keeps it for the next load when the save fails", async () => {
    saveVisit.mockRejectedValue(new Error("down"));
    signIn();
    await waitFor(() => expect(saveVisit).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(visitRecord()).toMatchObject({ firstDay: "2026-12-12" });
  });
});
