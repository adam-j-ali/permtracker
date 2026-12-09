import { afterEach, describe, expect, it, vi } from "vitest";

import { clearSignupSide, readSignupSide, saveSignupSide } from "../signupSide";

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe("the side picked at sign-up", () => {
  it("carries the pick to setup, and only a real side", () => {
    expect(readSignupSide()).toBeNull();
    saveSignupSide("waiting");
    expect(readSignupSide()).toBe("waiting");
    window.localStorage.setItem("pt-signup-side", "attorney");
    expect(readSignupSide()).toBeNull();
    saveSignupSide("managing");
    clearSignupSide();
    expect(readSignupSide()).toBeNull();
  });

  it("never throws when the browser refuses storage", () => {
    vi.spyOn(window.localStorage, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(window.localStorage, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(() => saveSignupSide("waiting")).not.toThrow();
    expect(readSignupSide()).toBeNull();
  });
});
