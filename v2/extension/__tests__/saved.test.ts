import { describe, expect, it } from "vitest";

import { pageFor } from "../src/pageFor";
import { NICKNAME_LIMIT, readSaved, removeNumber, saveNumber } from "../src/saved";

const store = () => {
  const m = new Map<string, unknown>();
  return {
    get: async (k: string) => ({ [k]: m.get(k) }),
    set: async (items: Record<string, unknown>) => void Object.entries(items).forEach(([k, v]) => m.set(k, v)),
  };
};

describe("saved numbers", () => {
  it("keeps one row a number, newest first, with a short nickname", async () => {
    const s = store();
    await saveNumber(s, "G-100-26045-123456", "  Mine  ");
    await saveNumber(s, "IOE0000000000", "x".repeat(99));
    const list = await saveNumber(s, "G-100-26045-123456", "Sam's");
    expect(list.map((r) => r.number)).toEqual(["G-100-26045-123456", "IOE0000000000"]);
    expect(list[0]!.nickname).toBe("Sam's");
    expect(list[1]!.nickname).toHaveLength(NICKNAME_LIMIT);
    expect(await removeNumber(s, "IOE0000000000")).toEqual(await readSaved(s));
    expect(await readSaved(s)).toHaveLength(1);
  });
});

describe("the right-click lookup", () => {
  it("opens a number's own page", () => {
    expect(pageFor("G-100-26045-123456")).toBe("https://permtracker.app/perm-case-status?case=G-100-26045-123456");
    expect(pageFor("EAC3512345678")).toBe("https://permtracker.app/uscis-case-status?receipt=EAC3512345678");
    expect(pageFor("IOE09123")).toBe("https://permtracker.app/uscis-receipt-blocks/IOE09123");
  });

  it("never carries other selected text to the site", () => {
    expect(pageFor("Jane Doe, A123456789")).toBe("https://permtracker.app/perm-case-status");
    expect(pageFor("some company name")).toBe("https://permtracker.app/perm-case-status");
  });
});
