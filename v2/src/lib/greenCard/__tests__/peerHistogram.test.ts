import { describe, expect, it } from "vitest";

import { peerHistogram } from "@/lib/greenCard/pictures";

const bins = { width: 60, top: 240, counts: [10, 30, 25, 15, 20] };

describe("peerHistogram", () => {
  it("draws one bar per span of days and marks the one the person is in", () => {
    const h = peerHistogram(bins, 130)!;
    expect(h.bars.map((b) => [b.from, b.to, b.n])).toEqual([
      [0, 59, 10],
      [60, 119, 30],
      [120, 179, 25],
      [180, 239, 15],
      [240, null, 20],
    ]);
    expect(h.bars.map((b) => b.you)).toEqual([false, false, true, false, false]);
  });

  it("counts exactly the people decided before the person's own span, and names that day", () => {
    const h = peerHistogram(bins, 130)!;
    expect(h.total).toBe(100);
    expect(h.before).toBe(40);
    expect(h.beforeDay).toBe(120);
    expect(h.words).toBe("40 of 100 people were decided before day 120.");
  });

  it("puts a person past the last span in the long tail", () => {
    const h = peerHistogram(bins, 900)!;
    expect(h.bars.at(-1)!.you).toBe(true);
    expect(h.before).toBe(80);
  });

  it("counts the first span's people while the person is in it", () => {
    expect(peerHistogram(bins, 12)!.words).toBe("10 of 100 people were decided within the first 60 days.");
  });

  it("draws nothing from buckets that don't add up to anyone", () => {
    expect(peerHistogram({ width: 30, top: 60, counts: [0, 0, 0] }, 10)).toBeNull();
    expect(peerHistogram(null, 10)).toBeNull();
  });
});
