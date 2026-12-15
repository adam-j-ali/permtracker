import { v } from "convex/values";

import { query } from "./_generated/server";

/**
 * Whether a consular case may show the travel-proclamation caution read from its country of birth
 * (src/lib/travelBan.ts). The Privacy Policy names country of birth for the visa bulletin line only, so the caution
 * stays closed until its line is live: the Convex env var TRAVEL_CAUTION_OPEN, set with
 * `npx convex env set TRAVEL_CAUTION_OPEN on`; anything but "on" is off.
 */
export const isOpen = query({
  args: {},
  returns: v.boolean(),
  handler: async () => process.env.TRAVEL_CAUTION_OPEN === "on",
});
