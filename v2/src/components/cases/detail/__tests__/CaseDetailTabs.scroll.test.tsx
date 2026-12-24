import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CaseDetailTabs } from "../CaseDetailTabs";

/** The tab bar keeps the open tab in view by moving itself: a new list of tabs never pulls the page back up to it. */
describe("CaseDetailTabs, on a new list of tabs", () => {
  const original = Element.prototype.scrollIntoView;
  afterEach(() => {
    Element.prototype.scrollIntoView = original;
  });

  it("never scrolls the page", () => {
    const pageScroll = vi.fn();
    Element.prototype.scrollIntoView = pageScroll;
    const tabs = (hidden: ("i140" | "eta9089")[]) => (
      <CaseDetailTabs activeTab="overview" onTabChange={() => {}} hidden={hidden}>
        <p>Body</p>
      </CaseDetailTabs>
    );
    const { rerender } = render(tabs(["i140"]));
    rerender(tabs(["i140", "eta9089"]));
    expect(pageScroll).not.toHaveBeenCalled();
  });
});
