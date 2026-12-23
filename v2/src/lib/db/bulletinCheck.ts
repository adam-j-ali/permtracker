import "server-only";

import { cache } from "react";

import { parseBulletinCheck, type BulletinCheck } from "@/lib/bulletinCheck";
import { one } from "./client";
import { softFail } from "@/lib/softRead";

/**
 * perm_docs['bulletin_backtest'], written by scripts/backtest_bulletin.py:
 * how the past-pace arithmetic held on past bulletins. Null when missing, and
 * the tools then print their figure without the tested line.
 */
const stored = cache(async (): Promise<string | null> => {
  const r = await one<{ json: string }>("SELECT json FROM perm_docs WHERE key = 'bulletin_backtest'").catch(softFail("bulletinCheck.one", null));
  return r ? String(r.json) : null;
});

export async function getBulletinCheck(): Promise<BulletinCheck | null> {
  const json = await stored();
  return json ? parseBulletinCheck(json) : null;
}

/** The family lines' own test, from the same stored result. Null until the backtest has run with them. */
export async function getFamilyBulletinCheck(): Promise<BulletinCheck | null> {
  const json = await stored();
  return json ? parseBulletinCheck(json, "family") : null;
}
