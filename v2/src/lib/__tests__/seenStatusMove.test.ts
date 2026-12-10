import { describe, expect, it } from "vitest";
import { seenStatusMove } from "../statusHistory";

const at = (day: string) => Date.parse(`${day}T15:00:00Z`);

describe("how our check came by a case's decision", () => {
  it("names the status it saw the case leave, so the decision is on or just before that day", () => {
    const got = seenStatusMove([{ at: at("2026-10-01"), from: "", to: "ANALYST REVIEW" }, { at: at("2026-11-20"), from: "ANALYST REVIEW", to: "CERTIFIED" }], "certified");
    expect(got).toEqual({ day: "2026-11-20", from: "ANALYST REVIEW" });
  });
  it("names no earlier status when it first saw the case already decided", () => {
    expect(seenStatusMove([{ at: at("2026-11-20"), from: "", to: "CERTIFIED" }], "CERTIFIED")).toEqual({ day: "2026-11-20", from: null });
  });
  it("knows nothing of a status it never saw", () => {
    expect(seenStatusMove([], "DENIED")).toBeNull();
  });
});
