import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import type { AccountEvent } from "@/lib/communityTimeline";

import { ShareTimeline } from "../ShareTimeline";

/**
 * The box for the updates the Chrome extension saved: unticked to start, nothing of them leaves until it's ticked and
 * Save is pressed, unticking takes them out again and leaves what the person typed.
 */

const UPDATES: AccountEvent[] = [
  { on: "2026-03-04", form: "i485", code: "IAF" },
  { on: "2026-06-01", form: "i485", code: "FTA0" },
];
const TYPED: AccountEvent = { on: "2026-05-05", form: "i140", code: "IK1" };
const BOX = /Add the updates our Chrome extension saved/;
const saves: Record<string, unknown>[] = [];

beforeEach(() => {
  saves.length = 0;
  vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://example.convex.cloud");
  window.localStorage.clear();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: { body?: string }) => {
      if (url.includes("/timeline/save")) {
        saves.push(JSON.parse(init!.body!) as Record<string, unknown>);
        return new Response(JSON.stringify({ ok: true, status: "approved", message: "Saved." }), { status: 200 });
      }
      return new Response(JSON.stringify({ ok: true, mine: null }), { status: 200 });
    }),
  );
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const show = (updates: readonly AccountEvent[], route: "adjustment" | "consular" = "adjustment") =>
  render(
    <ShareTimeline
      sharePath="/green-card-timelines"
      shareLabel="the green card timelines"
      road={{ route, basis: "employment" }}
      prefill={{ route, i140FiledOn: "2025-02-03", accountEvents: [TYPED] }}
      accountUpdates={updates}
    />,
  );
async function lastStep(): Promise<void> {
  await screen.findByText(/^(Question 1 of|Last step)/);
  for (let i = 0; i < 40; i++) {
    const next = screen.queryByRole("button", { name: "Next" });
    if (!next) return;
    fireEvent.click(next);
  }
}
const save = async () => {
  fireEvent.click(screen.getByRole("button", { name: "Save my timeline" }));
  await waitFor(() => expect(saves).toHaveLength(1));
  return saves[0]!;
};

describe("the updates the extension saved", () => {
  it("starts unticked, and a save without the tick sends none of them", async () => {
    show(UPDATES);
    await lastStep();
    expect(await screen.findByRole("checkbox", { name: BOX })).not.toBeChecked();
    const sent = await save();
    expect(sent.accountEvents).toEqual([TYPED]);
    expect(sent).not.toHaveProperty("readerConsentAt");
  });

  it("sends their day, form and code once it's ticked, with when it was ticked", async () => {
    show(UPDATES);
    await lastStep();
    fireEvent.click(await screen.findByRole("checkbox", { name: BOX }));
    const sent = await save();
    expect(sent.accountEvents).toHaveLength(3);
    expect(sent.accountEvents).toEqual(expect.arrayContaining([TYPED, ...UPDATES]));
    expect(typeof sent.readerConsentAt).toBe("number");
  });

  it("takes them out when it's unticked, and keeps what the person typed", async () => {
    show(UPDATES);
    await lastStep();
    const box = await screen.findByRole("checkbox", { name: BOX });
    fireEvent.click(box);
    fireEvent.click(box);
    const sent = await save();
    expect(sent.accountEvents).toEqual([TYPED]);
    expect(sent).not.toHaveProperty("readerConsentAt");
  });

  it("isn't offered with nothing to add, or for an adjustment's updates on a consular case", async () => {
    const { unmount } = show([]);
    await lastStep();
    expect(screen.queryByRole("checkbox", { name: BOX })).toBeNull();
    unmount();
    show(UPDATES, "consular");
    await lastStep();
    expect(screen.queryByRole("checkbox", { name: BOX })).toBeNull();
  });
});
