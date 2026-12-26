// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { ChartHoverLayer } from "../ChartHoverLayer";

const POINTS = [
  { x: 0, y: 10, label: "July 2026", value: "120 cases" },
  { x: 100, y: 20, label: "August 2026", value: "140 cases" },
];
const draw = () =>
  render(
    <svg viewBox="0 0 100 100">
      <ChartHoverLayer points={POINTS} plot={{ x: 0, y: 0, width: 100, height: 100 }} label="Cases by month" />
    </svg>,
  );
const said = () => screen.getByRole("status").textContent;

describe("a chart read by finger and by mouse", () => {
  beforeEach(() => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 100, 100));
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("closes when the mouse leaves", () => {
    draw();
    const chart = screen.getByRole("slider");
    fireEvent.pointerMove(chart, { pointerType: "mouse", clientX: 95 });
    expect(said()).toContain("August 2026");
    fireEvent.pointerLeave(chart, { pointerType: "mouse" });
    expect(said()).toBe("");
  });

  it("keeps a tap's figures when a mouse resting on the chart is said to leave", () => {
    draw();
    const chart = screen.getByRole("slider");
    fireEvent.pointerDown(chart, { pointerType: "touch", pointerId: 1, clientX: 95, clientY: 50 });
    fireEvent.pointerUp(chart, { pointerType: "touch", pointerId: 1, clientX: 95, clientY: 50 });
    expect(said()).toContain("August 2026");
    fireEvent.pointerLeave(chart, { pointerType: "mouse" });
    expect(said()).toContain("August 2026");
  });
});
