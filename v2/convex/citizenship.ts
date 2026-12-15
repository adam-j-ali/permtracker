import { v } from "convex/values";

import { query } from "./_generated/server";
import { citizenshipOpen } from "./lib/citizenship";

/**
 * For the pages: whether a case may keep the person's country of citizenship yet (CITIZENSHIP_OPEN,
 * lib/citizenship.ts). False until the switch is on, so nothing offers it while it's off.
 */
export const isOpen = query({
  args: {},
  returns: v.boolean(),
  handler: async () => citizenshipOpen(),
});
