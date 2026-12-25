import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { checkStamp, isLive, LIVE_FOR_MS, LIVE_SOURCE } from "@/lib/live";
import ROUTES from "../../../../scripts/known-routes.json";
import { LiveTag } from "../LiveTag";

const NOW = Date.parse("2026-12-24T20:00:00-05:00");

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("the Live tag", () => {
  it("says Live beside figures read within the last day", () => {
    render(<LiveTag at={NOW - 13 * 60_000} />);
    expect(screen.getByText("Live")).toBeTruthy();
  });

  it("is gone once the read is a day old, on a tab left open too", () => {
    render(<LiveTag at={NOW - LIVE_FOR_MS + 90_000} />);
    expect(screen.getByText("Live")).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(120_000);
    });
    expect(screen.queryByText("Live")).toBeNull();
  });

  it("never stands for a read that failed", () => {
    render(<LiveTag at={null} />);
    expect(screen.queryByText("Live")).toBeNull();
    expect(isLive(undefined, NOW)).toBe(false);
    expect(isLive(Number.NaN, NOW)).toBe(false);
  });
});

describe("a stored check stamp", () => {
  it("is the instant it names, or 7 AM Eastern of a day kept alone", () => {
    expect(checkStamp("2026-12-24T22:30:00Z")).toBe(Date.parse("2026-12-24T22:30:00Z"));
    expect(checkStamp("2026-12-24")).toBe(Date.parse("2026-12-24T07:00:00-05:00"));
    expect(checkStamp("2026-12-24T22:30:00")).toBe(Date.parse("2026-12-24T07:00:00-05:00"));
    expect(checkStamp(null)).toBeNull();
    expect(checkStamp("soon")).toBeNull();
  });
});

describe("the routes it's on", () => {
  it("are all routes the site has", () => {
    const known = JSON.stringify(ROUTES);
    const missing = Object.keys(LIVE_SOURCE).filter((r) => r !== "/" && !r.includes("[") && !known.includes(`"${r}"`));
    expect(missing).toEqual([]);
  });
});
