import "server-only";

/**
 * Whether the three parts made for USCIS's demo exist on this server: the admin's sandbox lookup, the list of sandbox
 * calls and the hand-run receipt check. Only the exact word "on" opens them; unset, as in production until the demo,
 * they answer as if they weren't there.
 */
export function sandboxDemoOpen(): boolean {
  return process.env.USCIS_DEMO_OPEN === "on";
}
