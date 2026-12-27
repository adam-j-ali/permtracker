/**
 * Render a template to HTML, or return undefined and let the send go out as text only. One helper for every alert
 * module (it was four copies).
 *
 * The renderer and the templates are imported DYNAMICALLY, and that is load-bearing rather than stylistic. Convex
 * loads a module for any function in it, and the alert modules also hold `subscribe`, the mutation behind an
 * unauthenticated HTTP route. A static `react-email` import made every cold subscribe pay for a React renderer it
 * never uses: measured, it pushed the "reject a long address cheaply" test from under 1s to 1.3-2.5s.
 *
 * `render` is async and can throw. Inside a notify sweep a throw is caught by the per-subscriber handler, which
 * correctly does NOT mark the row notified, so a template fault would leave every subscriber permanently due and
 * silently unmailed. Degrading to the text part keeps the one alert they signed up for, and the failure is recorded.
 */
import type { ReactElement } from "react";

import { recordError } from "./errorRecording";
import { createLogger } from "./logging";

const log = createLogger("EmailRender");

export async function renderOrTextOnly(
  ctx: Parameters<typeof recordError>[0],
  where: string,
  build: () => Promise<ReactElement>,
): Promise<string | undefined> {
  try {
    const { render } = await import("react-email");
    return await render(await build());
  } catch (error) {
    log.error("email render failed, sending text only", { where });
    await recordError(ctx, "action", where, error);
    return undefined;
  }
}

/**
 * An email's HTML and its plain-text version, both from the one template, so the text part carries the same facts and
 * links. For mail that has no hand-written text (the alerts have theirs, shared with Telegram and the push messages).
 */
export async function htmlAndText(email: ReactElement): Promise<{ html: string; text: string }> {
  const { render, toPlainText } = await import("react-email");
  const html = await render(email);
  return { html, text: toPlainText(html, { selectors: [{ selector: "h1", options: { uppercase: false } }] }) };
}
