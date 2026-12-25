import { describe, expect, it } from "vitest";
import { maySendOn } from "@/lib/auth/sendOn";

const store = () => {
  const kept = new Map<string, string>();
  return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
};
const HOUR = 60 * 60_000;

describe("a session on the sign-in page", () => {
  it("is sent on once, and again only after its hour or as a new session", () => {
    const tab = store();
    expect(maySendOn("a", tab, 1_000)).toBe(true);
    expect(maySendOn("a", tab, 1_500)).toBe(false);
    expect(maySendOn("a", tab, 1_000 + HOUR - 1)).toBe(false);
    expect(maySendOn("b", tab, 2_000)).toBe(true);
    expect(maySendOn("b", tab, 2_000 + HOUR)).toBe(true);
  });

  it("is never sent on where the tab can't remember, or when it can't be named", () => {
    const refuses = { getItem: () => null, setItem: () => { throw new Error("refused"); } };
    expect(maySendOn("a", refuses, 1)).toBe(false);
    expect(maySendOn("a", null, 1)).toBe(false);
    expect(maySendOn(null, store(), 1)).toBe(false);
  });
});
