import { v } from "convex/values";

import { query } from "./_generated/server";
import { personalDocDatesOpen } from "./lib/personalDocDates";

/**
 * For the pages: whether the days a passport, an I-94 and a visa stamp end may be kept yet (PERSONAL_DOC_DATES_OPEN,
 * lib/personalDocDates.ts). False until the switch is on, so nothing offers them while it's off.
 */
export const isOpen = query({
  args: {},
  returns: v.boolean(),
  handler: async () => personalDocDatesOpen(),
});
