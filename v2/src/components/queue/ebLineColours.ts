/**
 * The two lines' colours wherever EB-2 and EB-3 sit side by side: orange for EB-2 and
 * blue for EB-3, neither of them a status colour or the lime of the reader's own. A fill
 * for the chart and an ink edge for the key's swatch, which needs 3:1 against the page.
 */
export const EB_LINE_COLOURS = {
  EB2: { fill: "bg-chart-orange", edge: "border-data-warn-ink" },
  EB3: { fill: "bg-chart-blue", edge: "border-data-info-ink" },
} as const;
