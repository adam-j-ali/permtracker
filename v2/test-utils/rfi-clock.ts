import type { RfiClock } from "../convex/lib/perm";

/** How RFIs have gone, as the nightly backtest stores it: DOL's decision about 35 days after an RFI's own day. */
export const TEST_RFI_CLOCK: RfiClock = {
  leaveDays: { p25: 31, p50: 31, p75: 31 },
  afterLeaveDays: { p25: 2, p50: 4, p75: 7, p90: null },
  slowEndDays: 14,
  slowEndFrom: "an immigration attorney's estimate",
  watched: 1021,
  watchedFrom: "2026-08-27",
  test: null,
};
