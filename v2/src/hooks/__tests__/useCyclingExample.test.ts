import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { EXAMPLE_MS, EXAMPLE_ROUNDS, useCyclingExample } from "../useCyclingExample";

/**
 * The example in an empty box goes through the kinds of thing it takes while nobody is using it, and never changes
 * under a reader's eyes: it holds while the box is in use, while the tab is hidden, for a reader who asks for less
 * motion, and for good after its rounds, resting on the first (owner, Dec 2 2026).
 */
const EXAMPLES = ["one", "two", "three"] as const;
// One step at a time: each step's timer is set when the step before it has rendered.
const tick = (n = 1) => {
  for (let i = 0; i < n; i++) act(() => void vi.advanceTimersByTime(EXAMPLE_MS));
};
const setMotion = (less: boolean) =>
  vi.mocked(window.matchMedia).mockImplementation(
    (query: string) => ({ matches: less && query.includes("reduce"), media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn() }) as unknown as MediaQueryList,
  );
let hidden = false;

beforeEach(() => {
  vi.useFakeTimers();
  setMotion(false);
  hidden = false;
  Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
});
afterEach(() => vi.useRealTimers());

describe("useCyclingExample", () => {
  it("starts on the first example, the server's and the browser's alike, and goes through them in order", () => {
    const { result } = renderHook(() => useCyclingExample(EXAMPLES, false));
    expect(result.current).toBe("one");
    tick();
    expect(result.current).toBe("two");
    tick();
    expect(result.current).toBe("three");
    tick();
    expect(result.current).toBe("one");
  });

  it("holds the example showing while the box is in use, and goes on a full step after it's left", () => {
    const { result, rerender } = renderHook(({ held }) => useCyclingExample(EXAMPLES, held), { initialProps: { held: false } });
    tick();
    expect(result.current).toBe("two");
    rerender({ held: true });
    tick(5);
    expect(result.current).toBe("two");
    rerender({ held: false });
    act(() => void vi.advanceTimersByTime(EXAMPLE_MS - 1));
    expect(result.current).toBe("two");
    act(() => void vi.advanceTimersByTime(1));
    expect(result.current).toBe("three");
  });

  it("rests on the first for good after its rounds", () => {
    const { result } = renderHook(() => useCyclingExample(EXAMPLES, false));
    tick(EXAMPLES.length * EXAMPLE_ROUNDS);
    expect(result.current).toBe("one");
    tick(10);
    expect(result.current).toBe("one");
  });

  it("never changes for a reader who asks for less motion", () => {
    setMotion(true);
    const { result } = renderHook(() => useCyclingExample(EXAMPLES, false));
    tick(10);
    expect(result.current).toBe("one");
  });

  it("waits while the tab is hidden and goes on when it's shown again", () => {
    hidden = true;
    const { result } = renderHook(() => useCyclingExample(EXAMPLES, false));
    tick(4);
    expect(result.current).toBe("one");
    hidden = false;
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    tick();
    expect(result.current).toBe("two");
  });

  it("shows one example, still, when there's only one", () => {
    const { result } = renderHook(() => useCyclingExample(["only"], false));
    tick(5);
    expect(result.current).toBe("only");
  });
});
