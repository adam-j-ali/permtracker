import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ChartTips } from "../ChartTips";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push, replace: vi.fn(), prefetch: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn() }),
}));

beforeEach(() => {
  push.mockReset();
});

function linked() {
  return render(
    <ChartTips label="Decisions per day">
      <div data-tip={"Mon, Sep 28\n712 decided"} data-href="/perm-decision-activity?day=2026-09-28#day" data-testid="a" />
      <div data-tip={"Tue, Sep 29\n989 decided"} data-testid="b" />
    </ChartTips>,
  );
}

function chart() {
  return render(
    <ChartTips label="Decisions per day">
      <div data-tip={"Mon, Sep 28\n712 decided"} data-testid="a" />
      <div data-tip={"Tue, Sep 29\n989 decided"} data-testid="b" />
      <div data-testid="plain" />
    </ChartTips>,
  );
}

const group = () => screen.getByRole("group");
const tip = () => document.querySelector(".chart-tip");

describe("ChartTips", () => {
  it("shows a mark's figures when a mouse moves over it, and hides them on leaving", () => {
    chart();
    fireEvent.pointerMove(screen.getByTestId("b"), { pointerType: "mouse" });
    expect(tip()?.textContent).toBe("Tue, Sep 29989 decided");
    expect(screen.getByTestId("b").hasAttribute("data-tip-active")).toBe(true);

    fireEvent.pointerMove(screen.getByTestId("plain"), { pointerType: "mouse" });
    expect(tip()).toBeNull();
    expect(screen.getByTestId("b").hasAttribute("data-tip-active")).toBe(false);
  });

  it("keeps a tap's pop-up when a mouse resting on the chart is said to leave", () => {
    linked();
    fireEvent.pointerUp(screen.getByTestId("a"), { pointerType: "touch" });
    fireEvent.pointerLeave(group(), { pointerType: "mouse" });
    expect(tip()).not.toBeNull();
  });

  it("keeps the focus on the chart when a finger presses the pop-up's link, so the link is there for its click", () => {
    linked();
    fireEvent.pointerUp(screen.getByTestId("a"), { pointerType: "touch" });
    const link = document.querySelector(".chart-tip-open")!;
    fireEvent.pointerDown(link, { pointerType: "touch" });
    // The browser moves the focus on a mousedown nobody stopped.
    expect(fireEvent.mouseDown(link)).toBe(false);
    expect(tip()?.contains(link)).toBe(true);
  });

  it("toggles on tap, and ignores mouse clicks so a click never hides a hovered mark", () => {
    chart();
    fireEvent.pointerUp(screen.getByTestId("a"), { pointerType: "touch" });
    expect(tip()?.textContent).toContain("712 decided");
    fireEvent.pointerUp(screen.getByTestId("a"), { pointerType: "touch" });
    expect(tip()).toBeNull();

    fireEvent.pointerMove(screen.getByTestId("a"), { pointerType: "mouse" });
    fireEvent.pointerUp(screen.getByTestId("a"), { pointerType: "mouse" });
    expect(tip()?.textContent).toContain("712 decided");
  });

  it("is one tab stop whose arrow keys step through the marks and read each out", () => {
    chart();
    expect(group().getAttribute("tabindex")).toBe("0");
    fireEvent.keyDown(group(), { key: "ArrowRight" });
    expect(tip()?.textContent).toContain("712 decided");
    fireEvent.keyDown(group(), { key: "ArrowRight" });
    expect(tip()?.textContent).toContain("989 decided");
    expect(screen.getByRole("status").textContent).toBe("Tue, Sep 29, 989 decided");
    fireEvent.keyDown(group(), { key: "ArrowRight" });
    expect(tip()?.textContent).toContain("989 decided");
    fireEvent.keyDown(group(), { key: "Home" });
    expect(tip()?.textContent).toContain("712 decided");
    fireEvent.keyDown(group(), { key: "Escape" });
    expect(tip()).toBeNull();
  });

  it("opens a mark's page on a click, a second tap or Enter, and leaves a mark without one alone", () => {
    linked();
    fireEvent.pointerUp(screen.getByTestId("a"), { pointerType: "mouse", button: 0 });
    expect(push).toHaveBeenCalledWith("/perm-decision-activity?day=2026-09-28#day");

    push.mockReset();
    fireEvent.pointerUp(screen.getByTestId("a"), { pointerType: "touch" });
    expect(push).not.toHaveBeenCalled();
    expect(tip()?.textContent).toContain("712 decided");
    fireEvent.pointerUp(screen.getByTestId("a"), { pointerType: "touch" });
    expect(push).toHaveBeenCalledTimes(1);

    push.mockReset();
    fireEvent.pointerUp(screen.getByTestId("b"), { pointerType: "mouse", button: 0 });
    fireEvent.pointerUp(screen.getByTestId("b"), { pointerType: "touch" });
    fireEvent.pointerUp(screen.getByTestId("b"), { pointerType: "touch" });
    expect(push).not.toHaveBeenCalled();

    fireEvent.keyDown(group(), { key: "Home" });
    fireEvent.keyDown(group(), { key: "Enter" });
    expect(push).toHaveBeenCalledWith("/perm-decision-activity?day=2026-09-28#day");
  });
});

describe("ChartTips: a tapped mark with a page names its link", () => {
  const opens = () => document.querySelector(".chart-tip a");
  it("has \"Open <mark>\" in the pop-up, and a tap on it isn't taken for the chart's", () => {
    linked();
    fireEvent.pointerUp(screen.getByTestId("a"), { pointerType: "touch" });
    expect(opens()?.textContent).toBe("Open Mon, Sep 28");
    expect(opens()?.getAttribute("href")).toBe("/perm-decision-activity?day=2026-09-28#day");
    fireEvent.pointerUp(opens()!, { pointerType: "touch" });
    expect(opens()).toBeTruthy();
    // The press moves the focus from the chart to the link, before the click: the pop-up has to outlive that.
    group().focus();
    fireEvent.blur(group(), { relatedTarget: opens() });
    expect(opens()).toBeTruthy();
    fireEvent.blur(group(), { relatedTarget: document.body });
    expect(opens()).toBeNull();
    expect(push).not.toHaveBeenCalled();
  });

  it("opens nothing on the tap that showed the pop-up, when the link landed under the finger", () => {
    linked();
    fireEvent.pointerDown(screen.getByTestId("a"), { pointerType: "touch" });
    fireEvent.pointerUp(screen.getByTestId("a"), { pointerType: "touch" });
    // The browser gives that tap's click to what's under the finger as it lifts: the link. False means it was stopped.
    expect(fireEvent.click(opens()!)).toBe(false);
    // A press of its own is let through to the link.
    const went = vi.fn((e: Event) => e.preventDefault());
    opens()!.addEventListener("click", went);
    fireEvent.pointerDown(opens()!, { pointerType: "touch" });
    fireEvent.click(opens()!);
    expect(went).toHaveBeenCalledTimes(1);
  });

  it("says the key that opens it to a keyboard, and offers nothing for a mouse hover or a mark without a page", () => {
    linked();
    fireEvent.pointerMove(screen.getByTestId("a"), { pointerType: "mouse" });
    expect(opens()).toBeNull();
    fireEvent.pointerUp(screen.getByTestId("b"), { pointerType: "touch" });
    expect(opens()).toBeNull();
    fireEvent.keyDown(group(), { key: "Home" });
    expect(screen.getByRole("status").textContent).toContain("Press Enter to open Mon, Sep 28");
  });
});

describe("ChartTips: a finger", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("shows its mark while still down, and a scroll that starts on the chart shows nothing", () => {
    chart();
    fireEvent.pointerDown(screen.getByTestId("a"), { pointerType: "touch", pointerId: 1 });
    act(() => vi.advanceTimersByTime(60));
    expect(tip()?.textContent).toContain("712 decided");

    fireEvent.pointerCancel(screen.getByTestId("a"), { pointerType: "touch", pointerId: 1 });
    expect(tip()).toBeNull();
    fireEvent.pointerDown(screen.getByTestId("b"), { pointerType: "touch", pointerId: 2 });
    fireEvent.pointerCancel(screen.getByTestId("b"), { pointerType: "touch", pointerId: 2 });
    act(() => vi.advanceTimersByTime(500));
    expect(tip()).toBeNull();
  });

  it("keeps the mark it was showing when a scroll takes the finger, and drops it on a tap elsewhere", () => {
    chart();
    fireEvent.pointerUp(screen.getByTestId("a"), { pointerType: "touch" });
    fireEvent.pointerDown(screen.getByTestId("b"), { pointerType: "touch", pointerId: 1 });
    act(() => vi.advanceTimersByTime(60));
    fireEvent.pointerCancel(screen.getByTestId("b"), { pointerType: "touch", pointerId: 1 });
    expect(tip()?.textContent).toContain("712 decided");
    fireEvent.pointerDown(document.body, { pointerType: "touch", pointerId: 2 });
    expect(tip()).toBeNull();
  });

  it("is drawn outside the chart, so no box around the chart can cut it", () => {
    chart();
    fireEvent.pointerUp(screen.getByTestId("a"), { pointerType: "touch" });
    expect(group().contains(tip())).toBe(false);
    expect(tip()?.parentElement).toBe(document.body);
  });
});
