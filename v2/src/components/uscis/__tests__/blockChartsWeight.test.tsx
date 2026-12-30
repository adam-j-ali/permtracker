// @vitest-environment jsdom
/**
 * The receipt blocks pages draw a chart point per block and a bar per row of their long lists, so each one's markup is
 * multiplied by hundreds, in the HTML and again in the page's data (Dec 1 2026: the list page was 1.64 MB, over its
 * 1.5 MB budget). The chart takes its columns already pooled; a small bar's groups carry only their length and
 * fill.
 */
import { render } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { BlockApprovalChart } from "../BlockApprovalChart";
import { BlockMixBar } from "../BlockMixBar";
import type { PackedRun } from "@/lib/uscisSample";

describe("the approval chart's columns", () => {
  const block = (i: number) => `IOE09${100 + i}`;
  // Eight columns of three blocks.
  const runs: PackedRun[] = Array.from({ length: 8 }, (_, i) => [block(i * 3), block(i * 3 + 2), 60, 30]);
  const series = [{ form: "I-485", stopAfter: null, perColumn: 3, runs }];

  it("marks the reader's column and keeps tips out of the HTML", () => {
    const chart = <BlockApprovalChart series={series} highlight="IOE09104" />;
    expect(renderToStaticMarkup(chart)).not.toContain("data-tip");
    const { container } = render(chart);
    expect(container.querySelectorAll("tbody tr")).toHaveLength(8);
    expect(container.textContent).toContain("in your run of blocks, 50 are approved");
    expect(container.textContent).toContain("Yours");
    expect(container.querySelector("[data-href]")).toBeNull();
  });

  it("opens a block's page where a column is that block alone", () => {
    const alone: PackedRun[] = [0, 1, 2].map((i) => [block(i), block(i), 20, 10]);
    const { container } = render(<BlockApprovalChart series={[{ form: "I-485", stopAfter: null, perColumn: 1, runs: alone }]} />);
    expect([...container.querySelectorAll("[data-href]")].map((e) => e.getAttribute("data-href"))).toEqual(
      alone.map(([b]) => `/uscis-receipt-blocks/${b}`),
    );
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
