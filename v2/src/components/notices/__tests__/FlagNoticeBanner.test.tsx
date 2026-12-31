import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";

import { FlagNoticeBanner } from "../FlagNoticeBanner";

/**
 * DOL's notice on FLAG sits above every page's own title while it's up. On a phone it took 186 px of an 844 px screen
 * (Dec 8 2026: a scheduled maintenance notice pushed the answer of most data pages below the first screen), so it reads
 * as one line, and what it means here and DOL's own words sit behind it.
 */
const NOTICE = {
  heading: "Scheduled Maintenance",
  body: "FLAG will be unavailable Saturday from 8 AM to 2 PM Eastern for scheduled maintenance.",
  firstSeenAt: Date.UTC(2026, 11, 8, 21, 0),
  checkedAt: Date.UTC(2026, 11, 8, 21, 18),
};

afterEach(() => vi.unstubAllGlobals());

const answering = (notice: unknown) =>
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ notice }), { status: 200 })));

describe("FlagNoticeBanner", () => {
  it("draws nothing while no notice is up", async () => {
    answering(null);
    const { container } = render(<FlagNoticeBanner atHome />);
    await new Promise((r) => setTimeout(r, 20));
    expect(container.textContent).toBe("");
  });

  it("reads as one line, with what it means here and DOL's words behind it", async () => {
    answering(NOTICE);
    const { container } = render(<FlagNoticeBanner atHome />);
    await waitFor(() => expect(screen.getByRole("region", { name: "DOL notice on FLAG" })).toBeDefined());
    const details = container.querySelector("details")!;
    expect(details).not.toBeNull();
    expect(details.open).toBe(false);
    expect(details.querySelector("summary")!.textContent).toContain("DOL notice on FLAG: Scheduled Maintenance");
    // Nothing else is drawn outside the fold.
    const outside = [...container.querySelectorAll("p")].filter((p) => !details.contains(p));
    expect(outside).toHaveLength(0);
    const inside = details.textContent ?? "";
    expect(inside).toContain("Every status here comes from FLAG, so a change may show late.");
    expect(inside).toContain(NOTICE.body);
  });

  it("keeps a notice with no text of its own to one line too", async () => {
    answering({ ...NOTICE, body: "" });
    const { container } = render(<FlagNoticeBanner atHome />);
    await waitFor(() => expect(container.querySelector("summary")).not.toBeNull());
    expect(container.querySelector("details")!.textContent).toContain("so a change may show late");
  });
});
