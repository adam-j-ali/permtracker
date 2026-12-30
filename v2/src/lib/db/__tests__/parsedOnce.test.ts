import { describe, expect, it, vi } from "vitest";

import { parsedOnce } from "../parsedOnce";

describe("parsedOnce", () => {
  it("parses a text once and a new text again, so a kept answer is never an old figure's", () => {
    const parse = vi.fn((json: string) => JSON.parse(json) as { n: number });
    const first = parsedOnce("test-key", '{"n":1}', parse);
    expect(parsedOnce("test-key", '{"n":1}', parse)).toBe(first);
    expect(parsedOnce("test-key", '{"n":2}', parse).n).toBe(2);
    expect(parse).toHaveBeenCalledTimes(2);
  });

  it("asks a refused document again", () => {
    const parse = vi.fn((): null => null);
    parsedOnce("refused-key", "{}", parse);
    parsedOnce("refused-key", "{}", parse);
    expect(parse).toHaveBeenCalledTimes(2);
  });
});
