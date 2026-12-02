// @vitest-environment jsdom
/**
 * The master search's box records each search by its shape (site_search_submitted, surface "case-search"): the kind
 * of thing typed (a case number, a receipt, a month, a name), never the words, which can be a person's name or a case.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const capture = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analytics", () => ({ analytics: { capture } }));

const { CaseSearchBox } = await import("../CaseSearchBox");

afterEach(() => {
  cleanup();
  capture.mockClear();
  vi.unstubAllGlobals();
});

function search(words: string) {
  const onSearch = vi.fn();
  render(<CaseSearchBox value="" onSearch={onSearch} />);
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: words } });
  fireEvent.submit(screen.getByRole("search"));
  return onSearch;
}

describe("the master search's box records a search", () => {
  it("words: the search runs, and the event says a name was typed", () => {
    const onSearch = search("Acme Robotics");
    expect(onSearch).toHaveBeenCalledWith("Acme Robotics");
    expect(capture).toHaveBeenCalledWith("site_search_submitted", { surface: "case-search", shape: "name" });
    expect(JSON.stringify(capture.mock.calls)).not.toMatch(/Acme/i);
  });

  it("a case number opens its case, and the event says a case number was typed, never which", () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    search("G-100-26254-230507");
    expect(assign).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledWith("site_search_submitted", { surface: "case-search", shape: "case" });
    expect(JSON.stringify(capture.mock.calls)).not.toMatch(/26254/);
  });

  it("an empty box records nothing", () => {
    search("   ");
    expect(capture).not.toHaveBeenCalled();
  });
});
