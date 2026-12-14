/**
 * The way back to Your cases goes to the view the person came from: the full list (?all=1) when they opened a case
 * there, their own cases otherwise, and their own cases when the browser refuses storage.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import { casesViewHref, rememberCasesView } from "../casesView";

afterEach(() => {
  vi.restoreAllMocks();
  window.sessionStorage.clear();
});

describe("casesViewHref", () => {
  it("goes back to the full list after it was shown", () => {
    // Arrange
    rememberCasesView("all");
    // Act, Assert
    expect(casesViewHref()).toBe("/cases?all=1");
  });

  it("goes back to the person's own cases after those were shown, or with nothing remembered", () => {
    expect(casesViewHref()).toBe("/cases");
    rememberCasesView("all");
    rememberCasesView("mine");
    expect(casesViewHref()).toBe("/cases");
  });

  it("falls back to the person's own cases when storage refuses", () => {
    // A browser that blocks site data throws on touching window.sessionStorage at all.
    const blocked = vi.spyOn(window, "sessionStorage", "get").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    try {
      expect(() => rememberCasesView("all")).not.toThrow();
      expect(casesViewHref()).toBe("/cases");
    } finally {
      blocked.mockRestore();
    }
  });
});
