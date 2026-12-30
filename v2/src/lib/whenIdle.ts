/** When the page has settled: idle time where the browser offers it (not Safari), else a short pause. Returns the cancel. */
export function whenIdle(start: () => void): () => void {
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(start, { timeout: 3_000 });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(start, 1_500);
  return () => window.clearTimeout(id);
}
