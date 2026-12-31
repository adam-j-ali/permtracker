// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_KEEP_SIGNED_IN = "on";
});
import { IDLE_CLOCK_KEY } from "../idleClock";
import { KEEP_KEY } from "../keepSignedIn";
import { TIME_UP_ATTRIBUTE, TIME_UP_BOOT } from "../timeUpBoot";

const MIN = 60_000;
/** The page opens at this address: is the account hidden before anything paints? */
const hiddenAt = (path: string): boolean => {
  window.history.replaceState({}, "", path);
  document.documentElement.removeAttribute(TIME_UP_ATTRIBUTE);
  new Function(TIME_UP_BOOT)();
  return document.documentElement.hasAttribute(TIME_UP_ATTRIBUTE);
};
const lastHere = (minutesAgo: number) => localStorage.setItem(IDLE_CLOCK_KEY, String(Date.now() - minutesAgo * MIN));

describe("the app opened after its time ran out", () => {
  beforeEach(() => localStorage.clear());

  it("hides the account on every page of the app, and nothing on a public one", () => {
    lastHere(31);
    expect(hiddenAt("/dashboard")).toBe(true);
    expect(hiddenAt("/cases/abc/edit")).toBe(true);
    expect(hiddenAt("/visa-bulletin")).toBe(false);
    expect(hiddenAt("/login")).toBe(false);
  });

  it("shows it inside the half hour, on a kept device, and where no time was noted", () => {
    expect(hiddenAt("/dashboard")).toBe(false);
    lastHere(29);
    expect(hiddenAt("/dashboard")).toBe(false);
    lastHere(-5);
    expect(hiddenAt("/dashboard")).toBe(false);
    lastHere(600);
    localStorage.setItem(KEEP_KEY, JSON.stringify({ session: "s1" }));
    expect(hiddenAt("/dashboard")).toBe(false);
  });
});
