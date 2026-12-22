/** A posted time that moved and came back isn't "unchanged": the line drawn beside the words shows it moving. */
import { describe, expect, it } from "vitest";

import { changeSince } from "../PostedHistory";

describe("changeSince", () => {
  it.each([
    [[["2022-05-05", 30], ["2024-01-02", 30], ["2026-12-01", 30]], "unchanged since May 5, 2022"],
    [[["2022-05-05", 30], ["2024-01-02", 41], ["2026-12-01", 30]], "the same as on May 5, 2022"],
    [[["2022-05-05", 30], ["2026-12-01", 33.5]], "up 3.5 since May 5, 2022"],
    [[["2022-05-05", 30], ["2026-12-01", 11]], "down 19 since May 5, 2022"],
  ] as [[string, number][], string][])("%j reads %s", (points, words) => {
    expect(changeSince(points)).toBe(words);
  });
});
