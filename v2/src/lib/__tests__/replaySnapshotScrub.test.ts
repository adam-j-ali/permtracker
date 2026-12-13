import { describe, expect, it } from "vitest";

import { maskReplayAttribute, scrubSnapshotEvent } from "../analyticsRedact";

// Test receipts come from the IOE00000000xx family only.
const RECEIPT = "IOE0000000001";
const CASE = "G-100-26001-123456";

describe("a session replay leaves without identifiers, labels or private parameters", () => {
  it("masks an attribute by what it is", () => {
    expect(maskReplayAttribute("href", `/cases/new?receipt=${RECEIPT}&view=list`)).toBe("/cases/new?receipt=redacted&view=list");
    expect(maskReplayAttribute("href", `/perm-case-status?case=${CASE}`)).toBe("/perm-case-status?case=redacted");
    expect(maskReplayAttribute("aria-label", "Open the case for Acme Robotics")).toBe("***");
    expect(maskReplayAttribute("title", "Maria Lopez")).toBe("***");
    expect(maskReplayAttribute("data-employer", "Acme Robotics")).toBe("***");
    // What a replay needs to read stays: classes, roles, the analytics hook, a part's state.
    expect(maskReplayAttribute("class", "rounded border-2")).toBe("rounded border-2");
    expect(maskReplayAttribute("data-attr", "save-case")).toBe("save-case");
    expect(maskReplayAttribute("data-state", "open")).toBe("open");
    // Any other attribute still loses an identifier inside it.
    expect(maskReplayAttribute("id", `row-${RECEIPT}`)).toBe("row-[redacted]");
    expect(maskReplayAttribute("aria-label", "")).toBe("");
  });

  it("scrubs a recording event in place: the page address, attributes in the tree and in changes, stray strings", () => {
    const event = {
      event: "$snapshot",
      properties: {
        $snapshot_data: [
          { type: 4, data: { href: `https://permtracker.app/cases/new?receipt=${RECEIPT}`, width: 390, height: 844 } },
          {
            type: 2,
            data: {
              node: {
                type: 0,
                childNodes: [
                  {
                    type: 2,
                    tagName: "a",
                    attributes: { href: `/perm-case-status?case=${CASE}`, "aria-label": "Acme Robotics", class: "link" },
                    childNodes: [{ type: 3, textContent: "*****" }],
                  },
                ],
              },
            },
          },
          { type: 3, data: { source: 0, attributes: [{ id: 7, attributes: { title: "Maria Lopez", href: `/cases?q=${RECEIPT}` } }] } },
          { type: 6, data: { payload: { note: `seen ${RECEIPT} for a@b.co` } } },
        ],
      },
    };
    scrubSnapshotEvent(event);
    const text = JSON.stringify(event);
    expect(text).not.toContain(RECEIPT);
    expect(text).not.toContain(CASE);
    expect(text).not.toContain("Acme");
    expect(text).not.toContain("Maria");
    expect(text).not.toContain("a@b.co");
    const [meta, full, change] = event.properties.$snapshot_data;
    expect((meta as { data: { href: string } }).data.href).toBe("https://permtracker.app/cases/new?receipt=redacted");
    const link = (full as { data: { node: { childNodes: { attributes: Record<string, string> }[] } } }).data.node.childNodes[0];
    expect(link?.attributes).toEqual({ href: "/perm-case-status?case=redacted", "aria-label": "***", class: "link" });
    const mutation = (change as { data: { attributes: { attributes: Record<string, string> }[] } }).data.attributes[0];
    expect(mutation?.attributes).toEqual({ title: "***", href: "/cases?q=[redacted]" });
  });

  it("leaves every other event alone and survives a deep element tree", () => {
    const pageview = { event: "$pageview", properties: { $current_url: `/x?receipt=${RECEIPT}` } };
    scrubSnapshotEvent(pageview);
    expect(pageview.properties.$current_url).toContain(RECEIPT);
    const deepest = { attributes: { title: "deepest" } };
    let node: Record<string, unknown> = deepest;
    for (let i = 0; i < 20_000; i++) node = { childNodes: [node] };
    const deep = { event: "$snapshot", properties: { $snapshot_data: [{ type: 2, data: { node } }] } };
    expect(() => scrubSnapshotEvent(deep)).not.toThrow();
    expect(deepest.attributes.title).toBe("***");
  });
});
