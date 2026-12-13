/**
 * The two weeks session replay runs (Dec 14 to Dec 27 2026, Eastern days), in the signed-in app only, to see where
 * people get stuck in it. The Privacy Policy and the Terms name the same days; the recorder masks every input and all
 * on-screen text (src/instrumentation-client.ts), and nothing is recorded for anyone with usage analytics off or GPC.
 */
export const REPLAY_FROM = "2026-12-14";
export const REPLAY_UNTIL = "2026-12-27";

/** Whether an Eastern day (`YYYY-MM-DD`) falls in the replay window, both ends included. */
export function inReplayWindow(day: string): boolean {
  return day >= REPLAY_FROM && day <= REPLAY_UNTIL;
}
