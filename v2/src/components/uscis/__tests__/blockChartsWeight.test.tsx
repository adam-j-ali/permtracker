// @vitest-environment jsdom
/**
 * The receipt blocks pages draw a chart point per block and a bar per row of their long lists, so each one's markup is
 * multiplied by hundreds, in the HTML and again in the page's data (Dec 1 2026: the list page was 1.64 MB, over its
 * 1.5 MB budget). The chart takes packed points and draws them with tenth-of-a-unit coordinates; a small bar's groups
 * carry only their length and fill.
 */
import { render } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { BlockApprovalChart } from "../BlockApprovalChart";
import { BlockMixBar } from "../BlockMixBar";

describe("the approval chart's points", () => {
  it("draws packed points, each with coordinates to a tenth, and its tip once in the browser", () => {
    const chart = (
      <BlockApprovalChart series={[{ form: "I-485", stopAfter: "IOE09070", points: [["IOE09069", 3, 2, 0.667, 0.208, 0.939], ["IOE09070", 29, 21, 0.724, 0.543, 0.853]] }]} />
    );
    expect(renderToStaticMarkup(chart)).not.toContain("sampled I-485 cases");
    const html = render(chart).container.innerHTML;
    expect(html).toContain("21 of 29 sampled I-485 cases approved (72%)");
    expect(html).toContain("95% margin: 54% to 85%");
    const coords = [...html.matchAll(/ (?:y1|y2|cy)="([\d.]+)"/g)].map((m) => m[1]!);
    expect(coords.length).toBeGreaterThan(4);
    for (const c of coords) expect(c).toMatch(/^\d+(\.\d)?$/);
  });
});

describe("a small bar's groups", () => {
  it("carry only their length and fill, and the bar still names every group", () => {
    const mix = {
      total: 100,
      groups: [
        { key: "approved", label: "Approved", n: 60, share: 0.6, fill: "bg-chart-green", parts: [] },
        { key: "waiting", label: "Waiting", n: 40, share: 0.4, fill: "bg-chart-yellow", parts: [] },
      ],
    };
    const html = renderToStaticMarkup(<BlockMixBar mix={mix as never} label="The cases in IOE09391" size="sm" />);
    expect(html).toContain('aria-label="The cases in IOE09391: Approved 60%, Waiting 40%."');
    expect(html).toContain('<div class="min-w-[3px] bg-chart-green" style="flex:60"></div>');
    expect(html).not.toContain("items-center overflow-hidden");
  });
});
