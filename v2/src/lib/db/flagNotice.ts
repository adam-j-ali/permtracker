import "server-only";

import { one } from "@/lib/db/client";
import { liveFlagNotice, type FlagNotice } from "@/lib/flagNotice";
import { softFail } from "@/lib/softRead";

/** DOL's notice on FLAG to show now, or null: none up, too old to trust, or a read that failed. */
export async function readFlagNotice(): Promise<FlagNotice | null> {
  const row = await one<{ json: string }>("SELECT json FROM perm_docs WHERE key = ?", ["flag_notice"]).catch(softFail("db/flagNotice.one", null));
  let doc: unknown = null;
  try {
    doc = row ? JSON.parse(row.json) : null;
  } catch {
    doc = null;
  }
  return liveFlagNotice(doc, Date.now());
}
