"use client";

import { useEffect } from "react";

/**
 * One part of each small colour picture answers the mouse, in its own colours: a clock's hand points at the pointer, a
 * letter rises from its envelope. Never the whole picture tilting.
 *
 * Each picture is an image file (BoldPicture), drawn by scripts/bold-pictures/build.mjs with its moving part marked.
 * With a mouse, as the pointer comes near a picture this puts the picture's own SVG in the page in place of the image
 * and moves what its root names (`data-spot-act`):
 *   show-near  only the `data-spot-item` nearest the pointer shows (the calendar's month, the lime coin)
 *   lift       the part marked `data-spot-lift="dx dy"` moves by up to that much as the pointer comes near
 *   aim        the part marked `data-spot-aim="still angle"` turns on its own face to point at the pointer
 *   slide      the part marked `data-spot-slide="x y;x y"` runs along that line to the place nearest the pointer
 *   follow     the part marked `data-spot-follow="dx dy"` leans toward the pointer by up to that much each way
 * When the pointer leaves, the picture is its still self again. A phone, a pen, and a visitor who asks for reduced
 * motion get the still images only; nothing moves by itself.
 */

const MEDIA = "(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)";
/** Within this distance of a picture's centre, in screen pixels, the pointer moves it. */
export const REACH = 320;
/** A picture that points follows the pointer this much farther away. */
export const POINT_REACH = 900;
const EASE = "transform 260ms cubic-bezier(.2,.7,.2,1)";

type Pt = [number, number];
const ACTS = ["show-near", "lift", "aim", "slide", "follow"] as const;
type Act = (typeof ACTS)[number];

/** The index of the point nearest p. */
export function nearestIndex(points: readonly Pt[], p: Pt): number {
  let best = -1;
  let bestD = Infinity;
  points.forEach(([x, y], i) => {
    const d = (x - p[0]) ** 2 + (y - p[1]) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}

/** How far a lifting part has moved, 0 to 1, for a pointer `d` pixels from the picture's centre (eased). */
export function liftShare(d: number): number {
  const t = Math.min(1, Math.max(0, 1 - d / REACH));
  return t * t * (3 - 2 * t);
}

/** The clock angle (0 up, 90 right) from a dial's centre to a point on the dial's own face. */
export function aimAngle([across, down]: Pt): number {
  return (Math.atan2(across, -down) * 180) / Math.PI;
}

/** The turn nearest `from` that points the same way as `to`, so a hand never spins the long way round. */
export function nearestTurn(from: number, to: number): number {
  return to + 360 * Math.round((from - to) / 360);
}

/** Where on the line from a to b the pointer is nearest, never past an end. */
export function nearestOnLine(a: Pt, b: Pt, p: Pt): Pt {
  const [vx, vy] = [b[0] - a[0], b[1] - a[1]];
  const len = vx * vx + vy * vy;
  const t = len === 0 ? 0 : Math.min(1, Math.max(0, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / len));
  return [a[0] + vx * t, a[1] + vy * t];
}

/** "x y;x y" to points. */
export function parsePoints(s: string | null | undefined): Pt[] {
  if (!s) return [];
  return s
    .split(";")
    .map((pair) => pair.trim().split(/\s+/).map(Number))
    .filter((xy): xy is [number, number] => xy.length === 2 && xy.every(Number.isFinite));
}

interface Live {
  svg: SVGSVGElement;
  img: HTMLImageElement;
  act: Act;
  pivot: Pt | null;
  items: SVGGElement[];
  centres: Pt[];
  /** Which item the still picture shows. */
  still: number;
  chosen: number;
  /** The part that lifts, aims, slides or follows, with its numbers from the drawing. */
  mover: { el: SVGGElement; numbers: Pt[]; still: number; turn: number } | null;
}

let counter = 0;

async function bringToLife(wrapper: HTMLElement): Promise<Live | null> {
  const img = wrapper.querySelector("img");
  if (!img) return null;
  // "no-cache" asks the server whether the file changed (a 304 when it hasn't), so a browser never moves an old drawing.
  const res = await fetch(img.currentSrc || img.src, { cache: "no-cache" });
  if (!res.ok) return null;
  const root = new DOMParser().parseFromString(await res.text(), "image/svg+xml").documentElement;
  const act = ACTS.find((a) => a === root.dataset.spotAct);
  if (root.nodeName !== "svg" || !act) return null;
  // A page can hold the same picture twice, so each copy gets its own id.
  root.id = `${root.id}-live-${++counter}`;
  root.removeAttribute("width");
  root.removeAttribute("height");
  root.setAttribute("style", "display:block;width:100%;height:auto");
  root.setAttribute("aria-hidden", "true");
  const svg = document.importNode(root, true) as unknown as SVGSVGElement;
  wrapper.appendChild(svg);
  img.style.display = "none";

  const items = Array.from(svg.querySelectorAll<SVGGElement>("g[data-spot-item]"));
  const still = items.findIndex((g) => g.getAttribute("display") !== "none");
  // Centres in the picture's own units, measured with every item shown once.
  const centres = items.map((g, i) => {
    g.removeAttribute("display");
    const b = g.getBBox();
    if (i !== still) g.setAttribute("display", "none");
    return [b.x + b.width / 2, b.y + b.height / 2] as Pt;
  });
  const el = act === "show-near" ? null : svg.querySelector<SVGGElement>(`g[data-spot-${act}]`);
  const marked = el?.getAttribute(`data-spot-${act}`) ?? "";
  if (el) el.style.transition = EASE;
  const angle = Number(marked) || 0;
  return {
    svg,
    img,
    act,
    pivot: parsePoints(svg.dataset.pivot)[0] ?? null,
    items,
    centres,
    still,
    chosen: still,
    mover: el ? { el, numbers: parsePoints(marked), still: angle, turn: angle } : null,
  };
}

function choose(live: Live, index: number) {
  if (live.chosen === index) return;
  live.items[live.chosen]?.setAttribute("display", "none");
  live.items[index]?.removeAttribute("display");
  live.chosen = index;
}

/** The still picture again. */
function rest(live: Live) {
  choose(live, live.still);
  if (!live.mover) return;
  live.mover.turn = live.mover.still;
  live.mover.el.style.transform = "";
}

const shift = (el: SVGGElement, x: number, y: number) => {
  el.style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px)`;
};

function update(live: Live, wrapper: HTMLElement, px: number, py: number) {
  const { act, mover, pivot, svg } = live;
  const r = wrapper.getBoundingClientRect();
  const d = Math.hypot(px - (r.left + r.width / 2), py - (r.top + r.height / 2));
  if (d > (act === "aim" ? POINT_REACH : REACH)) return rest(live);
  const pointer = new DOMPoint(px, py);
  if (act === "aim") {
    // the group around the dial lays it on its face, so the pointer is read on that face
    const face = (mover?.el.parentNode as SVGGElement | undefined)?.getScreenCTM();
    if (!mover || !face) return;
    const on = pointer.matrixTransform(face.inverse());
    mover.turn = nearestTurn(mover.turn, aimAngle([on.x, on.y]));
    mover.el.style.transform = `rotate(${mover.turn.toFixed(1)}deg)`;
    return;
  }
  const ctm = svg.getScreenCTM();
  if (!ctm) return;
  const at = pointer.matrixTransform(ctm.inverse());
  const p: Pt = [at.x, at.y];
  if (act === "show-near") return choose(live, nearestIndex(live.centres, p));
  if (!mover) return;
  const [a, b] = mover.numbers;
  if (!a) return;
  if (act === "lift") return shift(mover.el, a[0] * liftShare(d), a[1] * liftShare(d));
  if (act === "slide") {
    if (b && pivot) shift(mover.el, ...nearestOnLine(a, b, [p[0] - pivot[0], p[1] - pivot[1]]));
    return;
  }
  const box = svg.viewBox.baseVal;
  const lean = (v: number, from: number, size: number) => Math.min(1, Math.max(-1, ((v - from) / size) * 2 - 1));
  shift(mover.el, a[0] * lean(p[0], box.x, box.width), a[1] * lean(p[1], box.y, box.height));
}

export function PictureMotion() {
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const media = window.matchMedia(MEDIA);
    const lives = new Map<HTMLElement, Live | "pending" | "failed">();
    let frame = 0;
    let px = -1e6;
    let py = -1e6;

    const tick = () => {
      frame = 0;
      // a page left by a client navigation takes its pictures with it
      lives.forEach((_, wrapper) => {
        if (!wrapper.isConnected) lives.delete(wrapper);
      });
      document.querySelectorAll<HTMLElement>("[data-spot]").forEach((wrapper) => {
        const r = wrapper.getBoundingClientRect();
        if (r.width === 0 || r.bottom < 0 || r.top > window.innerHeight) return;
        const state = lives.get(wrapper);
        if (state === undefined) {
          const d = Math.hypot(px - (r.left + r.width / 2), py - (r.top + r.height / 2));
          if (d > POINT_REACH) return;
          lives.set(wrapper, "pending");
          bringToLife(wrapper)
            .then((live) => {
              lives.set(wrapper, live ?? "failed");
              if (live) update(live, wrapper, px, py);
            })
            .catch(() => lives.set(wrapper, "failed"));
          return;
        }
        if (typeof state === "object" && wrapper.contains(state.svg)) update(state, wrapper, px, py);
      });
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      px = e.clientX;
      py = e.clientY;
      if (!frame) frame = window.requestAnimationFrame(tick);
    };
    const onOut = (e: MouseEvent) => {
      if (e.relatedTarget) return;
      lives.forEach((live) => typeof live === "object" && rest(live));
    };

    let on = false;
    const start = () => {
      if (on) return;
      on = true;
      window.addEventListener("pointermove", onMove, { passive: true });
      document.addEventListener("mouseout", onOut);
    };
    const stop = () => {
      if (!on) return;
      on = false;
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("mouseout", onOut);
      lives.forEach((live) => {
        if (typeof live !== "object") return;
        live.svg.remove();
        live.img.style.display = "";
      });
      lives.clear();
    };
    const sync = () => (media.matches ? start() : stop());
    sync();
    media.addEventListener("change", sync);
    return () => {
      stop();
      media.removeEventListener("change", sync);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);
  return null;
}
