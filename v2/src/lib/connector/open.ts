/**
 * Whether apps may sign in (Convex env CONNECTOR_SIGN_IN_OPEN), asked of Convex and kept for a minute. A read that
 * fails keeps the last answer for ten minutes, so a Convex hiccup doesn't disconnect anybody; with none that fresh it's
 * null, which is neither open nor closed. After a failure Convex is asked again in ten seconds, not on every call.
 */
import "server-only";

import { fetchQuery } from "convex/nextjs";

import { api } from "@convex/_generated/api";

const TTL_MS = 60_000;
const KEEP_MS = 10 * 60_000;
const RETRY_MS = 10_000;
let last: { at: number; open: boolean } | null = null;
let failedAt = -Infinity;

export async function connectorOpen(now = Date.now()): Promise<boolean | null> {
  if (last && now - last.at <= TTL_MS) return last.open;
  if (now - failedAt > RETRY_MS) {
    try {
      last = { at: now, open: (await fetchQuery(api.connectorApps.open, {})) === true };
      return last.open;
    } catch (err) {
      console.error("[connector] switch read failed", err instanceof Error ? err.name : typeof err);
      failedAt = now;
    }
  }
  return last && now - last.at <= KEEP_MS ? last.open : null;
}

export function clearConnectorOpenForTests(): void {
  last = null;
  failedAt = -Infinity;
}
