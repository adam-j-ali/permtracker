import { v } from "convex/values";

import { query } from "./_generated/server";
import { getCurrentUserIdOrNull } from "./lib/auth";
import { provedAddressOf } from "./lib/ownAddress";
import { OWN_ADDRESS_STARTS_AT_ONCE } from "./lib/ownAddressSwitch";

/** The signed-in account's proved address, which a follow form fills in and starts at once; null otherwise. */
export const mine = query({
  args: {},
  returns: v.union(v.string(), v.null()),
  handler: async (ctx) => {
    const userId = OWN_ADDRESS_STARTS_AT_ONCE ? await getCurrentUserIdOrNull(ctx) : null;
    return userId ? await provedAddressOf(ctx, userId) : null;
  },
});
