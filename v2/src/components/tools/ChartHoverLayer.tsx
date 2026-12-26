"use client";

import { useCallback, useId, useMemo, useRef, useState } from "react";

import { TipBox } from "@/components/data/TipBox";
import { useFinger } from "@/components/data/useFinger";
import { unpackRows, type PackedRows } from "@/lib/packRows";

/**
 * A readout for an SVG chart: point at it, or tab to it and use the arrows,
 * and it tells you the value under the cursor.
 *
 * WHY IT EXISTS. Every chart on this site drew a shape and two axis labels and
 * then had no answer to "what is that spike". A reader could see that something
 * happened in July and had no way to ask what. Gridlines at 0 / half / max are
 * a scale, not a readout.
 *
 * ONE LAYER, NOT SIX. Six charts needed the same behaviour, so the geometry
 * stays in each chart (it already knows its own scales) and only the
 * interaction lives here. The chart hands over the points it already plotted.
 *
 * KEYBOARD IS NOT OPTIONAL. This is the craft floor: a hover-only readout hides
 * the data from anyone not using a mouse, which on a phone is everybody. So the
 * layer is focusable, arrow keys step through points, Home and End jump to the
 * ends, and the active value is announced through a live region. A finger
 * reads a chart the way it reads every other one here (useFinger): the point
 * under it stays after it lifts.
 *
 * THE SVG IS A GROUP, NOT AN IMAGE. The layer is a control (a slider), and an
 * element with role="img" hides everything inside it from assistive tech, so
 * the chart's <svg> takes role="group" with its summary as the aria-label.
 *
 * THE READOUT IS PAGE TEXT (TipBox), not SVG text: drawn inside the chart it
 * shrank with it, to under 10px on a phone, and covered the line it was about.
 */

export interface HoverPoint {
  /** Plot coordinates, in the parent SVG's own viewBox units. */
  x: number;
  y: number;
  /** What this point IS, e.g. "Week of 14 Jul 2025". */
  label: string;
  /** The value, already formatted, e.g. "3,204 decisions". */
  value: string;
  /** An optional second line, e.g. a share or a comparison. */
  detail?: string;
}

export interface ChartHoverLayerProps {
  /** The points, or their rows packed (src/lib/packRows.ts) where a server page sends them. */
  points: readonly HoverPoint[] | PackedRows;
  /** The plot rectangle in viewBox units: where the pointer is live. */
  plot: { x: number; y: number; width: number; height: number };
  /** Accessible name for the focusable layer. */
  label: string;
  /** Draw a vertical rule through the active point. Off for scatter-like charts. */
  rule?: boolean;
}

export function ChartHoverLayer({
  points: given,
  plot,
  label,
  rule = true,
}: ChartHoverLayerProps) {
  const points = useMemo(() => ("r" in given ? unpackRows<HoverPoint>(given) : given), [given]);
  const [active, setActive] = useState<number | null>(null);
  const ref = useRef<SVGRectElement>(null);
  const dot = useRef<SVGCircleElement>(null);
  const touched = useRef(false);
  const dotMark = useCallback(() => dot.current, []);
  const chart = useCallback(() => ref.current?.ownerSVGElement ?? null, []);
  const hide = useCallback(() => setActive(null), []);
  const liveId = useId();

  const nearest = useCallback(
    (clientX: number) => {
      const el = ref.current;
      if (!el || points.length === 0) return null;
      const box = el.getBoundingClientRect();
      if (box.width === 0) return null;
      // Client pixels back into viewBox units. The rect IS the plot, so its
      // own box is the conversion; no assumption about page scale or zoom.
      const vx = plot.x + ((clientX - box.left) / box.width) * plot.width;
      let best = 0;
      let bestD = Infinity;
      for (let i = 0; i < points.length; i++) {
        const d = Math.abs(points[i]!.x - vx);
        if (d < bestD) { bestD = d; best = i; }
      }
      return best;
    },
    [points, plot.x, plot.width],
  );

  const finger = useFinger<number>({ at: (_, x) => nearest(x), current: () => active, show: setActive, hide, again: hide });

  const step = (delta: number) => {
    setActive((cur) => {
      const next = (cur ?? 0) + delta;
      return Math.max(0, Math.min(points.length - 1, next));
    });
  };

  if (points.length === 0) return null;
  const p = active === null ? null : points[active] ?? null;

  return (
    <g>
      {p ? (
        <g pointerEvents="none">
          {rule ? (
            <line
              x1={p.x}
              x2={p.x}
              y1={plot.y}
              y2={plot.y + plot.height}
              stroke="var(--foreground)"
              strokeWidth="1.5"
              opacity="0.45"
            />
          ) : null}
          <circle
            ref={dot}
            cx={p.x}
            cy={p.y}
            r="6"
            fill="var(--primary)"
            stroke="var(--foreground)"
            strokeWidth="2.5"
          />
          <TipBox lines={[p.label, p.value, ...(p.detail ? [p.detail] : [])]} mark={dotMark} chart={chart} onOutside={hide} />
        </g>
      ) : null}

      <rect
        ref={ref}
        x={plot.x}
        y={plot.y}
        width={plot.width}
        height={plot.height}
        fill="transparent"
        tabIndex={0}
        role="slider"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={points.length - 1}
        aria-valuenow={active ?? 0}
        aria-valuetext={p ? `${p.label}, ${p.value}` : label}
        aria-describedby={liveId}
        className="chart-hover"
        onPointerMove={(e) => {
          if (e.pointerType !== "mouse") return finger.move(e);
          touched.current = false;
          const i = nearest(e.clientX);
          if (i !== null) setActive(i);
        }}
        onPointerDown={(e) => {
          touched.current = e.pointerType !== "mouse";
          if (touched.current) finger.down(e);
        }}
        onPointerUp={(e) => {
          if (e.pointerType !== "mouse") finger.up(e);
        }}
        onPointerCancel={finger.cancel}
        onPointerLeave={(e) => {
          // With a mouse resting on the chart, a tap makes the browser say the mouse left: the tap's figures stay.
          if (e.pointerType === "mouse" && !touched.current) setActive(null);
        }}
        onFocus={(e) => {
          // A tap focuses it too, after the finger has picked its point.
          if (e.currentTarget.matches(":focus-visible")) setActive((cur) => cur ?? 0);
        }}
        onBlur={() => setActive(null)}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") { e.preventDefault(); step(1); }
          else if (e.key === "ArrowLeft") { e.preventDefault(); step(-1); }
          else if (e.key === "Home") { e.preventDefault(); setActive(0); }
          else if (e.key === "End") { e.preventDefault(); setActive(points.length - 1); }
          else if (e.key === "Escape") { setActive(null); }
        }}
      />

      {/* The value in text, for a screen reader. `aria-valuetext` covers the
          slider itself; this covers pointer use, where focus never moves. */}
      <foreignObject x={0} y={0} width={1} height={1} aria-hidden="false">
        <span
          id={liveId}
          {...{ xmlns: "http://www.w3.org/1999/xhtml" }}
          role="status"
          aria-live="polite"
          style={{
            position: "absolute", width: 1, height: 1, overflow: "hidden",
            clip: "rect(0 0 0 0)", whiteSpace: "nowrap",
          }}
        >
          {p ? `${p.label}, ${p.value}${p.detail ? `, ${p.detail}` : ""}` : ""}
        </span>
      </foreignObject>
    </g>
  );
}
