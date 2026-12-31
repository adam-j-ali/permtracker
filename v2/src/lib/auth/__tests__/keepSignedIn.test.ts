// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_KEEP_SIGNED_IN = "on";
});
import { askToKeep, dropOldAsk, keepsSession, someoneKept, stopKeeping } from "../keepSignedIn";

const NOW = 1_800_000_000_000;

describe("keeping a session on this device", () => {
  beforeEach(() => stopKeeping());

  it("ties the ask to the session that follows, and to no other", () => {
    askToKeep(true, NOW);
    expect(document.cookie).toContain("pt-keep=1");
    expect(keepsSession("s1", NOW + 60_000)).toBe(true);
    expect(keepsSession("s1", NOW + 20 * 86_400_000)).toBe(true);
    expect(keepsSession("s2", NOW + 60_000)).toBe(false);
    expect(document.cookie).not.toContain("pt-keep");
    expect(keepsSession("s1", NOW + 60_000)).toBe(false);
  });

  it("holds for someone who signs in on a public page and opens the app hours later", () => {
    askToKeep(true, NOW);
    expect(keepsSession("s1", NOW + 5 * 60 * 60_000)).toBe(true);
  });

  it("holds by the cookie alone once a phone has cleared the page's storage, and for that session only", () => {
    askToKeep(true, NOW);
    keepsSession("s1", NOW);
    localStorage.clear();
    expect(someoneKept()).toBe(true);
    expect(keepsSession("s1", NOW + 9 * 86_400_000)).toBe(true);
    expect(keepsSession("s2", NOW + 9 * 86_400_000)).toBe(false);
  });

  it("forgets an ask nobody finished, and a cookie left alone, on the next sign-in page, or unticked", () => {
    askToKeep(true, NOW);
    localStorage.clear();
    dropOldAsk();
    expect(keepsSession("s1", NOW + 1000)).toBe(false);
    askToKeep(true, NOW);
    dropOldAsk();
    expect(keepsSession("s1", NOW + 1000)).toBe(false);
    askToKeep(true, NOW);
    askToKeep(false, NOW);
    expect(keepsSession("s1", NOW + 1000)).toBe(false);
  });

  it("leaves a kept session alone when a sign-in page opens in another tab", () => {
    askToKeep(true, NOW);
    keepsSession("s1", NOW);
    dropOldAsk();
    expect(keepsSession("s1", NOW)).toBe(true);
  });

  it("keeps nothing where storage is refused", () => {
    askToKeep(true, NOW, null);
    expect(document.cookie).not.toContain("pt-keep");
    expect(keepsSession("s1", NOW, null)).toBe(false);
  });
});
