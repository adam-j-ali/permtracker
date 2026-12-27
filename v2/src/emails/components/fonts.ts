/**
 * The two type stacks every email uses. No mail app has the site's own faces, so each falls back to the system's.
 *
 * Ink is `#000001` and paper `#fffffe` across these templates, never the pure values: Gmail's dark mode rewrites pure
 * black and white and usually leaves an off-pure one alone.
 */
export const MONO_STACK =
  "'JetBrains Mono', ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, 'Liberation Mono', monospace";

export const SANS_STACK =
  "'Space Grotesk', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";
