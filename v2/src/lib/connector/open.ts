/**
 * Whether apps may sign in (Convex env CONNECTOR_SIGN_IN_OPEN), asked of Convex and kept for a minute. Null when it
 * can't be read, which is neither open nor closed; that's kept ten seconds, so an outage doesn't slow every call.
 */
import "server-only";

import { fetchQuery } from "convex/nextjs";

import { api } from "@convex/_generated/api";

const TTL_MS = 60_000;
const FAILED_TTL_MS = 10_000;
let kept: { at: number; open: boolean | null } | null = null;

export async function connectorOpen(now = Date.now()): Promise<boolean | null> {
  if (kept && now - kept.at <= (kept.open === null ? FAILED_TTL_MS : TTL_MS)) return kept.open;
  try {
    kept = { at: now, open: (await fetchQuery(api.connectorApps.open, {})) === true };
  } catch (err) {
    console.error("[connector] switch read failed", err instanceof Error ? err.name : typeof err);
    kept = { at: now, open: null };
  }
  return kept.open;
}

export function clearConnectorOpenForTests(): void {
  kept = null;
}
