import { useCallback, useMemo, useRef, type PointerEvent } from "react";

/** How far a finger moves before it's sliding along the chart, reading it. */
const SLIDE_PX = 8;

/**
 * For a chart whose columns do something in place when picked: whether a tap is the second one on a mark. ChartTips
 * shows a mark while the finger is still down, so by the time it lifts every mark looks as if it was showing already.
 * What was showing is read as the finger lands: `land` goes on `onPointerDownCapture`.
 */
export function useSecondTap() {
  const landed = useRef<{ mark: Element | null; x: number }>({ mark: null, x: 0 });
  const land = useCallback((e: PointerEvent) => {
    landed.current = { mark: e.target instanceof Element ? e.target.closest("[data-tip-active]") : null, x: e.clientX };
  }, []);
  const again = useCallback((mark: Element, x: number) => landed.current.mark === mark && Math.abs(x - landed.current.x) < SLIDE_PX, []);
  return useMemo(() => ({ land, again }), [land, again]);
}
