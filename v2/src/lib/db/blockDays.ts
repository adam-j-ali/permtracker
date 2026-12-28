import "server-only";

import { BLOCK_DAYS, type BlockDaysRead } from "@/lib/blockDays";
import { softFail } from "@/lib/softRead";
import { weeksBegin } from "@/lib/uscisWeeks";

import { getTwoWeeks } from "./uscisDecisions";
import { getBlockApprovalDays, getBlockWholeDays } from "./uscisSample";

/**
 * What a block's page (or a range's inside one) counts its approvals by day from; null when it can't be read, or before
 * the first load. `range` is the page's own numbers and `block` the block they're in, whose days they share.
 */
export async function readBlockDays(range: string, block: string): Promise<BlockDaysRead | null> {
  try {
    const [twoWeeks, whole] = await Promise.all([getTwoWeeks().catch(softFail("readBlockDays.getTwoWeeks", null)), getBlockWholeDays(block)]);
    if (!whole) return null;
    return { approvals: await getBlockApprovalDays(range, BLOCK_DAYS, twoWeeks ? weeksBegin(twoWeeks) : ""), whole, twoWeeks };
  } catch (error) {
    return softFail("readBlockDays", null)(error);
  }
}
