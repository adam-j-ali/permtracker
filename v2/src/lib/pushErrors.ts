/**
 * A visitor who says no to the browser's notification prompt (or closes it) made a choice: the page tells them how to
 * allow notifications, and nothing is reported as an error (Sentry JAVASCRIPT-NEXTJS-6H, Dec 8 2026).
 */
export class PushPermissionDeniedError extends Error {
  constructor() {
    super("Push notification permission denied");
    this.name = "PushPermissionDeniedError";
  }
}

export function isPushRefusal(error: unknown): boolean {
  return error instanceof PushPermissionDeniedError;
}

export const PUSH_REFUSED_WORDS = "Your browser has notifications off for this site. Allow them in its settings, then try again.";
