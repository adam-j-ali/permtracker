import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { clearSignupSide, readSignupSide, saveSignupSide } from "../signupSide";

// Its own storage, so a spy another test file leaves on the shared one can't change what this reads.
function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k: string) => (m.has(k) ? (m.get(k) as string) : null),
    key: (i: number) => [...m.keys()][i] ?? null,
    removeItem: (k: string) => void m.delete(k),
    setItem: (k: string, v: string) => void m.set(k, String(v)),
  };
}

beforeEach(() => {
  vi.stubGlobal("localStorage", memoryStorage());
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the side picked at sign-up", () => {
  it("carries the pick to setup, and only a real side", () => {
    const own = memoryStorage();
    vi.stubGlobal("localStorage", own);
    expect(readSignupSide()).toBeNull();
    saveSignupSide("waiting");
    expect(own.getItem("pt-signup-side")).toBe("waiting");
    expect(readSignupSide()).toBe("waiting");
    window.localStorage.setItem("pt-signup-side", "attorney");
    expect(readSignupSide()).toBeNull();
    saveSignupSide("managing");
    clearSignupSide();
    expect(readSignupSide()).toBeNull();
  });

  it("never throws when the browser refuses storage", () => {
    const refusing = memoryStorage();
    refusing.getItem = () => {
      throw new Error("blocked");
    };
    refusing.setItem = () => {
      throw new Error("blocked");
    };
    vi.stubGlobal("localStorage", refusing);
    expect(() => saveSignupSide("waiting")).not.toThrow();
    expect(readSignupSide()).toBeNull();
  });
});
