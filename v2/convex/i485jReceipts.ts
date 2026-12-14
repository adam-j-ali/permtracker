import { v } from "convex/values";

import { query } from "./_generated/server";
import { i485jReceiptsOpen } from "./lib/i485jReceipts";

/**
 * For the pages: whether an I-485J (Supplement J) receipt may be kept on a case yet (I485J_RECEIPTS_OPEN,
 * lib/i485jReceipts.ts). False until the switch is on, so nothing offers it while it's off.
 */
export const isOpen = query({
  args: {},
  returns: v.boolean(),
  handler: async () => i485jReceiptsOpen(),
});
