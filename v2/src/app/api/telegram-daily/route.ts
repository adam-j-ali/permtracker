/**
 * The Telegram bot's day message (/today at once, /daily each evening), worded (src/lib/telegramDaily.ts) from the same
 * readings the pages print: the change feed's day for each DOL program, our check of DOL's PERM queue, the USCIS
 * sample's decisions and the months their blocks were received, the newest bulletin and the policy feed. Convex asks
 * with the site's shared secret and delivers the parts each chat chose (convex/telegramDaily.ts). A reading that fails
 * leaves its part out and is named in `unread`; it never reads as a day with nothing.
 */

import { NextResponse } from "next/server";

import { getChangeDay } from "@/lib/db/changes";
import { getPermLine } from "@/lib/db/permLine";
import { getProcessingTimes } from "@/lib/db/processingTimes";
import { getNewestBulletin } from "@/lib/db/bulletin";
import { listPolicyNotices } from "@/lib/db/policyNotices";
import { getDayDecisions } from "@/lib/db/uscisDecisions";
import { getBlockReceivedSpans } from "@/lib/db/uscisSample";
import { summariseDay } from "@/lib/dailyUpdate";
import { dolNow, dolPwdNow, pwdLine } from "@/lib/dolNow";
import { docExplainers } from "@/lib/policy/ruleExplainers";
import { secretMatches } from "@/lib/secretMatch";
import { softFail } from "@/lib/softRead";
import { composeDailyParts, type DailyPart, type DayCounts } from "@/lib/telegramDaily";
import { approvalsByReceived, permStepsOf, topCertifiers } from "@/lib/telegramDailyInputs";
import { easternDay } from "@/lib/time";
import { SITE_URL } from "@/lib/constants/site";
import type { ChangeProgram } from "@/lib/changeProgram";

export async function POST(request: Request): Promise<NextResponse> {
  if (!(await secretMatches(request.headers.get("x-revalidate-secret"), process.env.REVALIDATE_SECRET))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const day = easternDay();
  const [feed, times, permLine, decisions, bulletin, notices, spans] = await Promise.all([
    getChangeDay(day).catch(softFail("telegram-daily.changes", null)),
    getProcessingTimes().catch(softFail("telegram-daily.processingTimes", null)),
    getPermLine().catch(softFail("telegram-daily.permLine", null)),
    getDayDecisions(day).catch(softFail("telegram-daily.decisions", null)),
    // A failed read apart from an empty archive (null), so the bulletin can be named unread.
    getNewestBulletin().catch(softFail("telegram-daily.bulletin", UNREAD)),
    listPolicyNotices(60).catch(softFail("telegram-daily.policy", null)),
    getBlockReceivedSpans().catch(softFail("telegram-daily.blockSpans", null)),
  ]);
  // A program's counts only when the feed holds all its rows: a capped day would undercount, so it's left out.
  const whole = (p: ChangeProgram) => !!feed && (feed.byProgram[p] ?? 0) <= feed.changes.filter((c) => c.program === p).length;
  const counts = (p: ChangeProgram): DayCounts | null => (feed && whole(p) ? summariseDay(day, feed.changes, p) : null);
  const programs = { perm: counts("perm"), pwd: counts("pwd"), lca: counts("lca"), seasonal: counts("seasonal") };
  const now = times ? dolNow(times, permLine) : permLine ? dolNow(null, permLine) : null;
  const explainers = docExplainers();
  const parts = composeDailyParts({
    day,
    ...programs,
    permSteps: feed && whole("perm") ? permStepsOf(feed.changes) : null,
    permFront: now?.frontier ? { month: now.frontier, by: now.checkedOn ? `our check of ${now.checkedOn}` : "DOL's own table" } : null,
    pwdQueue: times ? pwdLine(dolPwdNow(times)) : null,
    uscis: decisions,
    uscisReceived: decisions && spans ? approvalsByReceived(decisions, spans) : null,
    bulletinMonth: bulletin === UNREAD ? null : (bulletin?.month ?? null),
    policy: notices
      ? notices
          .filter((x) => x.publicationDate === day && x.status !== "withdrawn")
          .map((x) => ({ type: x.type, title: x.title, url: explainers.get(x.documentNumber) ? `${SITE_URL}${explainers.get(x.documentNumber)}` : `${SITE_URL}/policy-changes#doc-${encodeURIComponent(x.documentNumber)}` }))
      : null,
    employers: feed && whole("perm") ? topCertifiers(feed.changes) : null,
  });
  // The parts whose figures couldn't be read (a failed reading, or a program the feed capped), so a chat asking for
  // them at once (/today) hears that instead of a day with nothing. The evening message leaves them out.
  const unread: DailyPart[] = [
    ...(Object.keys(programs) as (keyof typeof programs)[]).filter((p) => programs[p] === null),
    ...(decisions === null ? (["uscis"] as const) : []),
    ...(bulletin === UNREAD ? (["bulletin"] as const) : []),
    ...(notices === null ? (["policy"] as const) : []),
    ...(!feed || !whole("perm") ? (["employers"] as const) : []),
  ];
  const asOf = new Date().toLocaleTimeString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
  return NextResponse.json({ day, asOf, parts, unread });
}

const UNREAD = Symbol("unread");
