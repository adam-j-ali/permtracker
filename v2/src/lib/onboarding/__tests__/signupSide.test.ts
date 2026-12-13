import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { clearSignupSide, readSignupSide, saveSignupSide, sideFromAddress } from "../signupSide";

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

describe("a side named in the address", () => {
  it("is read from ?side= and only for the two sides", () => {
    expect(sideFromAddress("?side=waiting")).toBe("waiting");
    expect(sideFromAddress("?next=/dashboard&side=managing")).toBe("managing");
    expect(sideFromAddress("?side=admin")).toBeNull();
    expect(sideFromAddress("")).toBeNull();
  });

  it("starts sign-up on it, and keeps it so setup reads it too", () => {
    expect(readSignupSide("?side=waiting")).toBe("waiting");
    expect(readSignupSide("")).toBe("waiting");
  });
  it.each(["?side=beneficiary", "?role=beneficiary", "?type=immigrant"])("explicit personal intent overrides a prior managing visit %s", (search) => {
    saveSignupSide("managing");
    expect(readSignupSide(search)).toBe("waiting");
    expect(readSignupSide("")).toBe("waiting");
  });
  it("respects an explicit current side and ignores unrelated parameters", () => {
    expect(sideFromAddress("?side=managing&role=beneficiary")).toBe("managing");
    expect(sideFromAddress("?role=admin")).toBeNull();
    expect(sideFromAddress("?next=/example?side=beneficiary")).toBeNull();
  });
});

