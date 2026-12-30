// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { addShiftTarget, noteShift } from "@/lib/shiftTarget";

const moved = (value: number, node: Node) => ({
  value,
  hadRecentInput: false,
  startTime: 4200,
  sources: [{ node, previousRect: { y: 100 }, currentRect: { y: 340 } }],
});

describe("what an analytics event says moved", () => {
  it("names the element, never its text, a typed value or an attribute's value", () => {
    const box = document.createElement("input");
    box.id = "case";
    box.className = "field wide";
    box.value = "typed-secret";
    box.setAttribute("data-private", "typed-secret");
    box.setAttribute("aria-label", "typed-secret");
    box.textContent = "typed-secret";
    noteShift(moved(0.4, box));

    const event = { event: "$web_vitals", properties: { $web_vitals_CLS_value: 0.4 } as Record<string, unknown> };
    addShiftTarget(event);
    expect(event.properties).toMatchObject({ shift_moved: "input#case.field.wide[data-private]", shift_seconds: 4, shift_down: 240, shift_page: "/", shift_translated: false });

    // An id with a digit in it can name a record.
    box.id = "row-j57a2";
    noteShift(moved(0.5, box));
    addShiftTarget(event);
    expect(event.properties.shift_moved).toBe("input.field.wide[data-private]");
  });

  it("says nothing for a shift under the line or on another event", () => {
    const quiet = { event: "$web_vitals", properties: { $web_vitals_CLS_value: 0.05 } };
    const other = { event: "$pageview", properties: { $web_vitals_CLS_value: 0.4 } };
    addShiftTarget(quiet);
    addShiftTarget(other);
    expect(quiet.properties).not.toHaveProperty("shift_moved");
    expect(other.properties).not.toHaveProperty("shift_moved");
  });
});
