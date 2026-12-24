// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, fireEvent, act } from "@testing-library/react";

const capture = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analytics", () => ({ analytics: { capture } }));

import {
  SEARCH_MISS_ON,
  queryShape,
  hrefGroup,
  searchDestination,
  searchMissText,
  trackQuestionOpened,
  trackSearchMiss,
  trackSearchSent,
  useAlertFormTelemetry,
} from "../funnelEvents";

describe("question_opened", () => {
  beforeEach(() => capture.mockClear());

  it("sends nothing while its switch is off, nor for a question that isn't on the list", () => {
    trackQuestionOpened("premium-fee", "header", false);
    trackQuestionOpened(undefined, "header", true);
    expect(capture).not.toHaveBeenCalled();
  });
});

describe("search_miss", () => {
  beforeEach(() => capture.mockClear());

  it("sends nothing while its switch is off", () => {
    trackSearchMiss("green card for chefs", false);
    expect(capture).not.toHaveBeenCalled();
  });

  it("follows the site's switch by default", () => {
    trackSearchMiss("green card for chefs");
    expect(capture.mock.calls.length).toBe(SEARCH_MISS_ON ? 1 : 0);
  });

  it("sends the kind and the words of a search that found nothing, cut to 60 characters, and nothing else", () => {
    trackSearchMiss("  green   card  for   chefs ", true);
    expect(capture).toHaveBeenCalledWith("search_miss", { kind: "words", query: "green card for chefs" });
    const long = "a".repeat(70);
    trackSearchMiss(long, true);
    expect(capture).toHaveBeenLastCalledWith("search_miss", { kind: "words", query: "a".repeat(60) });
  });

  it("never sends a number or an address that could name a filing or a person", () => {
    for (const typed of [
      "G-100-26254-230507",
      "g10026254230507",
      "IOE0000000003",
      "IOE09123",
      "2025-11",
      "A123456789",
      "555 867 5309",
      "123-45-6789",
      "me@example.com",
      "ab",
    ]) {
      expect(searchMissText(typed), typed).toBeNull();
    }
    expect(searchMissText("15-1252")).toBe("15-1252");
    trackSearchMiss("me@example.com", true);
    expect(capture).not.toHaveBeenCalled();
  });
});

describe("site_search_submitted from the header's box", () => {
  beforeEach(() => capture.mockClear());

  it("sends the kind of thing typed and the kind of page it opened, never the thing", () => {
    trackSearchSent("case", "/perm-case-status?case=G-100-26254-230507");
    trackSearchSent("receipt", "/uscis-case-status?receipt=IOE0000000012");
    trackSearchSent("name", "/perm-employers/acme-corp");
    trackSearchSent("month", "/perm-queue/2026-04");
    trackSearchSent("date", "/perm-queue/2026-04/15");
    trackSearchSent("words", "/case-search?q=jane%20doe");
    expect(capture.mock.calls).toEqual([
      ["site_search_submitted", { surface: "header", kind: "case", to: "case" }],
      ["site_search_submitted", { surface: "header", kind: "receipt", to: "receipt" }],
      ["site_search_submitted", { surface: "header", kind: "name", to: "employer" }],
      ["site_search_submitted", { surface: "header", kind: "month", to: "month" }],
      ["site_search_submitted", { surface: "header", kind: "date", to: "day" }],
      ["site_search_submitted", { surface: "header", kind: "words", to: "all-results" }],
    ]);
    // Nothing typed travels: no number, receipt, slug or words in any event.
    const sent = JSON.stringify(capture.mock.calls);
    for (const typed of ["G-100", "IOE00", "acme", "jane", "2026-04"]) expect(sent, typed).not.toContain(typed);
  });

  it("names the page kinds a search can open", () => {
    expect(searchDestination("/perm-queue")).toBe("page");
    expect(searchDestination("/perm-queue/2026-04/15?x=1")).toBe("day");
    expect(searchDestination("/tools/perm-timeline-calculator?month=2026-04")).toBe("estimate");
    expect(searchDestination("/perm-attorneys/fragomen")).toBe("firm");
  });
});

describe("queryShape", () => {
  it("names what was typed without keeping it", () => {
    expect(queryShape("")).toBe("empty");
    expect(queryShape("   ")).toBe("empty");
    expect(queryShape("G-100-26254-230507")).toBe("case");
    expect(queryShape("g10026254230507")).toBe("case-undashed");
    expect(queryShape("G 100 26254 230507")).toBe("case-undashed");
    expect(queryShape("P-100-26161-003499")).toBe("case");
    expect(queryShape("IOE0000000000")).toBe("receipt");
    expect(queryShape("2025-11")).toBe("month");
    expect(queryShape("Adobe")).toBe("name");
    expect(queryShape("2025-13")).toBe("name");
  });
});

describe("hrefGroup", () => {
  it("reads the kind of place from the address alone", () => {
    expect(hrefGroup("/perm-case-status?case=G-100-26254-230507")).toBe("case");
    expect(hrefGroup("/tools/perm-timeline-calculator?month=2025-11")).toBe("estimate");
    expect(hrefGroup("/perm-employers/adobe-inc")).toBe("employer");
    expect(hrefGroup("/perm-employers/compare")).toBe("page");
    expect(hrefGroup("/perm-employers/under-review")).toBe("page");
    expect(hrefGroup("/perm-attorneys/fragomen")).toBe("firm");
    expect(hrefGroup("/perm-wages/software-developers")).toBe("job");
    expect(hrefGroup("/case-search?q=adobe")).toBe("all-results");
    expect(hrefGroup("/guides/perm-on-hold")).toBe("article");
    expect(hrefGroup("/perm-processing-times")).toBe("page");
  });
});

describe("useAlertFormTelemetry", () => {
  let observers: { cb: IntersectionObserverCallback; disconnect: () => void }[] = [];
  beforeEach(() => {
    capture.mockClear();
    observers = [];
    class FakeIO {
      cb: IntersectionObserverCallback;
      constructor(cb: IntersectionObserverCallback) {
        this.cb = cb;
        observers.push(this as never);
      }
      observe() {}
      disconnect() {}
    }
    vi.stubGlobal("IntersectionObserver", FakeIO);
  });

  function Form() {
    const t = useAlertFormTelemetry("case", "perm");
    return (
      <form ref={t.observe} onFocusCapture={t.onFocusCapture}>
        <input aria-label="email" />
        <input aria-label="other" />
      </form>
    );
  }

  it("counts the form as seen once and started once, with no address", () => {
    const { getByLabelText } = render(<Form />);
    const seen = () => observers[0]!.cb([{ isIntersecting: true } as IntersectionObserverEntry], {} as never);
    act(seen);
    act(seen);
    fireEvent.focus(getByLabelText("email"));
    fireEvent.focus(getByLabelText("other"));
    expect(capture.mock.calls).toEqual([
      ["alert_form_viewed", { kind: "case", source: "perm" }],
      ["alert_form_started", { kind: "case", source: "perm" }],
    ]);
  });

  it("does not count a form that never came into view", () => {
    render(<Form />);
    act(() => observers[0]!.cb([{ isIntersecting: false } as IntersectionObserverEntry], {} as never));
    expect(capture).not.toHaveBeenCalled();
  });
});
