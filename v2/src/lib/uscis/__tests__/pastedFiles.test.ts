import { describe, expect, it } from "vitest";

import { readPastedFiles, shownName, textOf } from "@/lib/uscis/pastedFiles";

const bytes = (...b: number[]) => new Uint8Array([...b, ...new Array<number>(20).fill(1)]);
const utf16 = (s: string, big: boolean) => {
  const out = [...(big ? [0xfe, 0xff] : [0xff, 0xfe])];
  for (const c of s) out.push(...(big ? [c.charCodeAt(0) >> 8, c.charCodeAt(0) & 255] : [c.charCodeAt(0) & 255, c.charCodeAt(0) >> 8]));
  return new Uint8Array(out);
};

describe("a chosen file", () => {
  it("reads text of any encoding, whatever the file is called", async () => {
    expect(textOf(new TextEncoder().encode('{"a":1}'))).toEqual({ text: '{"a":1}' });
    expect(textOf(utf16('{"a":1}', false))).toEqual({ text: '{"a":1}' });
    expect(textOf(utf16('{"a":1}', true))).toEqual({ text: '{"a":1}' });
    const [f] = await readPastedFiles([new File(['{"a":1}'], "IOE0000000000", { lastModified: Date.parse("2026-12-01T17:00:00Z") })], "2026-12-21");
    expect(f).toEqual({ name: "IOE0000000000", on: "2026-12-01", text: '{"a":1}' });
  });

  it("turns back a picture, a PDF, a Word file and an empty file, each for what it is", () => {
    for (const b of [bytes(0x89, 0x50, 0x4e, 0x47), bytes(0xff, 0xd8, 0xff), bytes(0x25, 0x50, 0x44, 0x46), bytes(0x50, 0x4b, 0x03, 0x04), bytes(0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70)]) {
      expect(textOf(b)).toEqual({ problem: "not-text" });
    }
    expect(textOf(new Uint8Array())).toEqual({ problem: "empty" });
    expect(textOf(new Uint8Array(4_000_001).fill(65))).toEqual({ problem: "too-big" });
  });

  it("never dates a file later than today, and says when the browser couldn't open one", async () => {
    const ahead = new File(["x"], "a.txt", { lastModified: Date.parse("2027-05-01T17:00:00Z") });
    const broken = Object.assign(new File(["x"], "b.txt", { lastModified: 0 }), { arrayBuffer: () => Promise.reject(new Error("gone")) });
    const [a, b] = await readPastedFiles([ahead, broken], "2026-12-21");
    expect(a!.on).toBe("2026-12-21");
    expect(b).toMatchObject({ name: "b.txt", problem: "unopened" });
  });

  it("shows a receipt in a file's name masked", () => {
    expect(shownName("ioe0000000000 (1).json")).toBe("ioe••••••0000 (1).json");
    expect(shownName("notes.txt")).toBe("notes.txt");
  });
});
