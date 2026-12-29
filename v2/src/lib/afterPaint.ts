/**
 * Runs `work` once the browser has drawn the frame after this press, so a tap shows its pressed control before a long
 * redraw starts (a search that redraws every filter and figure held the next picture past half a second on a phone).
 */
export function afterPaint(work: () => void): void {
  requestAnimationFrame(() => setTimeout(work, 0));
}
