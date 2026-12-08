/**
 * The Telegram bot's evening message, worded (src/lib/telegramDaily.ts) from the same readings the pages print: the
 * change feed's day for each DOL program, DOL's queue lines, the USCIS sample's decisions and the newest bulletin.
 * Convex asks once each evening (convex/telegramDaily.ts) with the site's shared secret and delivers the parts each
 * chat chose. A reading that fails leaves its part out; it never reads as a day with nothing.
 */

import { NextResponse } from "next/server";

import { getChangeDay } from "@/lib/db/changes";
import { getPermLine } from "@/lib/db/permLine";
import { getProcessingTimes } from "@/lib/db/processingTimes";
import { getNewestBulletin } from "@/lib/db/bulletin";
import { getDayDecisions } from "@/lib/db/uscisDecisions";
import { summariseDay } from "@/lib/dailyUpdate";
import { dolNow, dolPwdNow, pwdLine, queueLine } from "@/lib/dolNow";
import { secretMatches } from "@/lib/secretMatch";
import { softFail } from "@/lib/softRead";
import { composeDailyParts, type DayCounts } from "@/lib/telegramDaily";
import { easternDay } from "@/lib/time";
import type { ChangeProgram } from "@/lib/changeProgram";

export async function POST(request: Request): Promise<NextResponse> {
  if (!(await secretMatches(request.headers.get("x-revalidate-secret"), process.env.REVALIDATE_SECRET))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const day = easternDay();
  const [feed, times, permLine, decisions, bulletin] = await Promise.all([
    getChangeDay(day).catch(softFail("telegram-daily.changes", null)),
    getProcessingTimes().catch(softFail("telegram-daily.processingTimes", null)),
    getPermLine().catch(softFail("telegram-daily.permLine", null)),
    getDayDecisions(day).catch(softFail("telegram-daily.decisions", null)),
    getNewestBulletin().catch(softFail("telegram-daily.bulletin", null)),
  ]);
  // A program's counts only when the feed holds all its rows: a capped day would undercount, so it's left out.
  const counts = (p: ChangeProgram): DayCounts | null => {
    if (!feed) return null;
    const s = summariseDay(day, feed.changes, p);
    return s.total < (feed.byProgram[p] ?? 0) ? null : s;
  };
  const parts = composeDailyParts({
    day,
    perm: counts("perm"),
    pwd: counts("pwd"),
    lca: counts("lca"),
    seasonal: counts("seasonal"),
    permQueue: times ? queueLine(dolNow(times, permLine)) : null,
    pwdQueue: times ? pwdLine(dolPwdNow(times)) : null,
    uscis: decisions,
    bulletinMonth: bulletin?.month ?? null,
  });
  return NextResponse.json({ day, parts });
}
