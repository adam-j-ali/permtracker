import { describe, expect, it } from "vitest";

import {
  onTimeline,
  timelineSwitchFor,
  timelineSwitchForEdit,
  timelineSwitchForNewCase,
} from "./timelineShow";

const open = { caseStatus: "recruitment" };
const closed = { caseStatus: "closed" };

describe("the timeline's one switch per case", () => {
  it("follows the case while unset: on while open, off once closed; set, it holds", () => {
    expect(onTimeline(open)).toBe(true);
    expect(onTimeline(closed)).toBe(false);
    expect(onTimeline({ ...open, showOnTimeline: false })).toBe(false);
    expect(onTimeline({ ...closed, showOnTimeline: true })).toBe(true);
  });

  it("stores a new case's switch only when it was asked off", () => {
    expect(timelineSwitchForNewCase(undefined)).toBeUndefined();
    expect(timelineSwitchForNewCase(true)).toBeUndefined();
    expect(timelineSwitchForNewCase(false)).toBe(false);
  });

  it("reads the form's value sent back unchanged as no change, and a different one as the person's choice", () => {
    expect(timelineSwitchForEdit(open, true)).toBe("keep");
    expect(timelineSwitchForEdit(closed, false)).toBe("keep");
    expect(timelineSwitchForEdit(open, undefined)).toBe("keep");
    expect(timelineSwitchForEdit(open, false)).toBe(false);
    expect(timelineSwitchForEdit(closed, true)).toBe(true);
    expect(timelineSwitchForEdit({ ...open, showOnTimeline: false }, true)).toBe(true);
  });

  it("puts a case on or off with the smallest switch that does it", () => {
    expect(timelineSwitchFor(open, true)).toBeUndefined();
    expect(timelineSwitchFor(open, false)).toBe(false);
    expect(timelineSwitchFor(closed, true)).toBe(true);
    expect(timelineSwitchFor(closed, false)).toBeUndefined();
  });
});
