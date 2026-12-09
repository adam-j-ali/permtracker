import { describe, expect, it } from "vitest";

import { blocksEl, MAX_BLOCKS, parseBlock, parseBlocks, safeHref, safeSrc } from "../src/blocks";

describe("blocks the site sends", () => {
  it("draws only a version this extension knows, and skips a block type it doesn't", () => {
    expect(parseBlocks({ v: 2, blocks: [{ t: "heading", text: "x" }] })).toBeNull();
    expect(parseBlocks({ v: 1, blocks: [] })).toBeNull();
    expect(parseBlocks({ v: 1, blocks: [{ t: "hologram", text: "x" }, { t: "heading", text: "Your I-485" }] })).toEqual([
      { t: "heading", text: "Your I-485", level: 2 },
    ]);
  });

  it("holds links to permtracker.app and the person's own USCIS account, and pictures to permtracker.app", () => {
    expect(safeHref("https://permtracker.app/uscis-case-status")).toBe("https://permtracker.app/uscis-case-status");
    expect(safeHref("https://my.uscis.gov/account/applicant")).toBe("https://my.uscis.gov/account/applicant");
    expect(safeHref("https://permtracker.app.evil.com/x")).toBeNull();
    expect(safeHref("javascript:alert(1)")).toBeNull();
    expect(safeHref("https://evil.example/")).toBeNull();
    expect(safeSrc("https://my.uscis.gov/x.png")).toBeNull();
    expect(safeSrc("https://permtracker.app/images/x.webp")).toBe("https://permtracker.app/images/x.webp");
    expect(parseBlock({ t: "links", links: [{ text: "Bad", href: "https://evil.example/" }] })).toBeNull();
    expect(parseBlock({ t: "image", src: "https://permtracker.app/a.png" })).toBeNull(); // no words for a screen reader
  });

  it("caps counts, lengths and shares, and keeps tints to the site's own colours", () => {
    const many = { v: 1, blocks: Array.from({ length: MAX_BLOCKS + 20 }, () => ({ t: "divider" })) };
    expect(parseBlocks(many)).toHaveLength(MAX_BLOCKS);
    expect((parseBlock({ t: "text", text: "a".repeat(5_000) }) as { text: string }).text).toHaveLength(600);
    expect(parseBlock({ t: "bar", label: "Approved", share: 7 })).toMatchObject({ share: 1, tint: "good" });
    expect(parseBlock({ t: "pill", text: "Pending", tint: "neon" })).toEqual({ t: "pill", text: "Pending", tint: "flat" });
    expect(parseBlock({ t: "timeline", items: [{ when: "Dec 8", text: "Updated", code: "<b>" }] })).toMatchObject({
      items: [{ code: null }],
    });
  });

  it("sets every value as text, opens links in a new tab, and marks the step you're on", () => {
    const blocks = parseBlocks({
      v: 1,
      blocks: [
        { t: "heading", text: "<img src=x onerror=alert(1)>" },
        { t: "pill", text: "Case was approved", tint: "good" },
        { t: "steps", items: [{ text: "Filed", state: "done" }, { text: "Interview", state: "now" }, { text: "Card", state: "ahead" }] },
        { t: "timeline", items: [{ when: "Dec 8, 2026, 3:12 PM", text: "USCIS updated your case without a new notice", now: true }] },
        { t: "bar", label: "Approved in your block", share: 0.42, text: "42%" },
        { t: "links", links: [{ text: "Open your USCIS account", href: "https://my.uscis.gov/" }] },
        { t: "celebrate", title: "Approved", text: "Your I-765 was approved." },
      ],
    })!;
    const card = blocksEl(document, blocks);
    expect(card.querySelector("img")).toBeNull();
    expect(card.querySelector("h2")?.textContent).toBe("<img src=x onerror=alert(1)>");
    expect(card.querySelector(".pill")?.className).toBe("pill tint-good");
    expect(card.querySelector(".b-steps [aria-current=step]")?.textContent).toBe("Interview");
    expect(card.querySelector(".b-timeline li.now")?.getAttribute("aria-current")).toBe("step");
    expect((card.querySelector(".b-bar-fill") as HTMLElement).style.width).toBe("42%");
    expect(card.querySelector(".b-bar-track")?.getAttribute("aria-label")).toBe("Approved in your block: 42%");
    const a = card.querySelector("a")!;
    expect([a.target, a.rel]).toEqual(["_blank", "noopener noreferrer"]);
    expect(card.querySelector(".b-celebrate")?.getAttribute("role")).toBe("status");
    expect(card.querySelector(".confetti")?.getAttribute("aria-hidden")).toBe("true");
    expect(card.querySelector(".stamp")?.textContent).toBe("Approved");
  });
});
