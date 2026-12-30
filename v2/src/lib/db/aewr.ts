import "server-only";

import { cache } from "react";

import { AEWR_DOC, aewrFrom, type Aewr } from "@/lib/aewr";
import { one } from "./client";

/** DOL's H-2A wage rates, null before the first load. */
export const getAewr = cache(async (): Promise<Aewr | null> => {
  const row = await one<{ json: string }>("SELECT json FROM perm_docs WHERE key = ?", [AEWR_DOC]);
  return row ? aewrFrom(String(row.json)) : null;
});
