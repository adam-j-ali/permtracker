import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ pathname: "/uscis-case-status", search: "" }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(nav.search),
}));

import { NavigationProgress, PROGRESS_DELAY_MS, PROGRESS_GIVE_UP_MS } from "../NavigationProgress";
import { signalNavigation } from "@/lib/navigationProgress";

function page() {
  const out = render(
    <div>
      <NavigationProgress />
      <a href="/uscis-decisions">Decisions</a>
      <a href="/uscis-case-status">This page</a>
      <a href="/uscis-case-status#how">A heading here</a>
      <a href="https://www.uscis.gov/">USCIS</a>
      <a href="/open-data/x.csv" download>
        A file
      </a>
      <a href="/perm-queue" target="_blank">
        New tab
      </a>
      <form action="/case-search" method="get">
        <button type="submit">Search</button>
      </form>
    </div>,
  );
  const bar = () => out.container.querySelector("[data-nav-progress]") as HTMLElement;
  const click = (text: string, init: MouseEventInit = {}) =>
    act(() => {
      const a = [...out.container.querySelectorAll("a")].find((x) => x.textContent === text)!;
      a.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ...init }));
    });
  return { out, bar, click };
}

describe("NavigationProgress", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    nav.pathname = "/uscis-case-status";
    nav.search = "";
    window.history.replaceState(null, "", "/uscis-case-status");
    // jsdom would navigate on a link's default action; the router does that in the app.
    document.addEventListener("click", (e) => e.preventDefault());
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("shows on a tap of a link to another page, after a short wait, and ends when the page arrives", () => {
    const { out, bar, click } = page();
    expect(bar().dataset.on).toBeUndefined();
    click("Decisions");
    act(() => void vi.advanceTimersByTime(PROGRESS_DELAY_MS - 10));
    expect(bar().dataset.on).toBeUndefined();
    act(() => void vi.advanceTimersByTime(20));
    expect(bar().dataset.on).toBe("true");
    nav.pathname = "/uscis-decisions";
    out.rerender(<div><NavigationProgress /></div>);
    expect(bar().dataset.on).toBeUndefined();
  });

  it("never shows for a page that arrives inside the wait", () => {
    const { out, bar, click } = page();
    click("Decisions");
    nav.pathname = "/uscis-decisions";
    out.rerender(<div><NavigationProgress /></div>);
    act(() => void vi.advanceTimersByTime(PROGRESS_DELAY_MS * 3));
    expect(bar().dataset.on).toBeUndefined();
  });

  it("stays out of the way of a click that doesn't load a page", () => {
    const { bar, click } = page();
    for (const [text, init] of [
      ["This page", {}],
      ["A heading here", {}],
      ["USCIS", {}],
      ["A file", {}],
      ["New tab", {}],
      ["Decisions", { metaKey: true }],
      ["Decisions", { ctrlKey: true }],
      ["Decisions", { button: 1 }],
    ] as const) {
      click(text, init as MouseEventInit);
      act(() => void vi.advanceTimersByTime(PROGRESS_DELAY_MS * 2));
      expect(bar().dataset.on, `${text} ${JSON.stringify(init)}`).toBeUndefined();
    }
  });

  it("shows for a search form sent to another page", () => {
    const { out, bar } = page();
    act(() => {
      out.container.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    act(() => void vi.advanceTimersByTime(PROGRESS_DELAY_MS + 10));
    expect(bar().dataset.on).toBe("true");
  });

  it("gives up on a navigation that never arrives, so the bar never stays for good", () => {
    const { bar, click } = page();
    click("Decisions");
    act(() => void vi.advanceTimersByTime(PROGRESS_DELAY_MS + 10));
    expect(bar().dataset.on).toBe("true");
    act(() => void vi.advanceTimersByTime(PROGRESS_GIVE_UP_MS));
    expect(bar().dataset.on).toBeUndefined();
  });

  it("shows for a navigation a page starts in code, and marks the form whose search started it", () => {
    const { out, bar } = page();
    act(() => signalNavigation("/uscis-receipt-blocks/IOE09392"));
    act(() => void vi.advanceTimersByTime(PROGRESS_DELAY_MS + 10));
    expect(bar().dataset.on).toBe("true");
    nav.pathname = "/uscis-receipt-blocks/IOE09392";
    out.rerender(<div><NavigationProgress /></div>);
    expect(bar().dataset.on).toBeUndefined();
  });

  it("marks the form being sent, so its button can show a spinner, and clears it when the page arrives", () => {
    const { out } = page();
    const form = out.container.querySelector("form")!;
    act(() => void form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    expect(form.dataset.submitting).toBeUndefined();
    act(() => void vi.advanceTimersByTime(PROGRESS_DELAY_MS + 10));
    expect(form.dataset.submitting).toBe("true");
    nav.pathname = "/case-search";
    out.rerender(<div><NavigationProgress /><form /></div>);
    expect(form.dataset.submitting).toBeUndefined();
  });

  it("tells a screen reader only when the wait is long", () => {
    const { out, click } = page();
    const status = () => out.container.querySelector("[role=status]")!.textContent;
    click("Decisions");
    act(() => void vi.advanceTimersByTime(PROGRESS_DELAY_MS + 10));
    expect(status()).toBe("");
    act(() => void vi.advanceTimersByTime(1000));
    expect(status()).toBe("Loading the page");
  });
});
