/**
 * The Telegram bot's lookups (/office, /nvc, /consulate, /wages, /premium, /approvals, /court, /h1b, /records, /tps, /refusals): which place the chat's words name, and its figures worded
 * from the same readings its page prints (src/lib/telegramLookup.ts). Convex asks with the site's shared secret, as it
 * asks /api/telegram-daily, after charging the chat and the lookups' own day's pool (convex/telegramLookup.ts), and
 * sends the answer. It reads, never writes.
 *
 * The secret first, then the body's shape (a known kind, words no longer than the kind allows), before any
 * read. A reading the answer needs that fails answers 503, so the bot says it couldn't be read, never "no such
 * place"; a reading it can do without (people's reports, an office's own family-based time) is left out instead.
 */

import { NextResponse } from "next/server";

import { readApprovalsAsk } from "@convex/lib/telegramApprovals";
import { readRecordsAsk } from "@convex/lib/telegramRecords";
import { LOOKUP_KINDS, lookupWordsMax, readMonthWords, takesNoWords, type LookupKind } from "@convex/lib/telegramLookup";
import { doc } from "@/lib/db/publicData";
import { getSampleMonths } from "@/lib/db/uscisSample";
import { getDailyMoves, getFiledMonths, getFormDecisions, getFormPace, getMonthSoFar, getWeeklyWaits } from "@/lib/db/uscisDecisions";
import { h1bAnswer } from "@/lib/h1bSixYear";
import { answerNamed, court, filingMonth, records, refusals, tps } from "@/lib/namedLookups";
import { secretMatches } from "@/lib/secretMatch";
import { softFail } from "@/lib/softRead";
import { approvalsAnswer } from "@/lib/telegramApprovals";
import { nvcAnswer, type NvcReadingLike } from "@/lib/telegramLookup";
import { easternDay } from "@/lib/time";

/** A body is a kind and a few words: anything longer isn't one. */
const BODY_MAX = 1024;

async function readAsk(request: Request): Promise<{ kind: LookupKind; q: string } | null> {
  let body: unknown;
  try {
    // A body that can't be read, is too long or isn't JSON is no lookup.
    const raw = await request.text();
    if (!raw || raw.length > BODY_MAX) return null;
    body = JSON.parse(raw);
  } catch {
    return null;
  }
  const { kind, q } = (typeof body === "object" && body !== null ? body : {}) as { kind?: unknown; q?: unknown };
  if (typeof kind !== "string" || !(LOOKUP_KINDS as readonly string[]).includes(kind)) return null;
  const words = typeof q === "string" ? q.trim() : "";
  if (words.length > lookupWordsMax(kind as LookupKind) || (!takesNoWords(kind as LookupKind) && !words)) return null;
  return { kind: kind as LookupKind, q: words };
}

async function filedReads() {
  const [doc, sample] = await Promise.all([getFiledMonths().catch(softFail("telegram-lookup.filed", null)), getSampleMonths().catch(softFail("telegram-lookup.sample", null))]);
  return { doc, sample };
}

export async function POST(request: Request): Promise<NextResponse> {
  if (!(await secretMatches(request.headers.get("x-revalidate-secret"), process.env.REVALIDATE_SECRET))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const ask = await readAsk(request);
  if (!ask) return NextResponse.json({ error: "A lookup is a kind and the words naming the place." }, { status: 400 });
  const approvals = ask.kind === "approvals" ? readApprovalsAsk(ask.q, easternDay()) : null;
  if (ask.kind === "approvals" && !approvals) return NextResponse.json({ error: "Approvals are counted one form at a time." }, { status: 400 });
  const month = ask.kind === "month" ? readMonthWords(ask.q) : null;
  if (ask.kind === "month" && !month) return NextResponse.json({ error: "A filing month is a form and a month." }, { status: 400 });
  const list = ask.kind === "records" ? readRecordsAsk(ask.q, easternDay()) : null;
  if (ask.kind === "records" && !list) return NextResponse.json({ error: "A record list is its name and a month." }, { status: 400 });
  try {
    const answer = approvals
      ? await approvalsAnswer(approvals, { month: getMonthSoFar, decisions: getFormDecisions, waits: () => getWeeklyWaits().catch(softFail("telegram-lookup.waits", null)), filed: filedReads, moves: () => getDailyMoves().catch(softFail("telegram-lookup.moves", null)), pace: () => getFormPace().catch(softFail("telegram-lookup.pace", null)), today: easternDay() })
      : ask.kind === "h1b"
        ? h1bAnswer(ask.q, easternDay())
        : month
          ? await filingMonth(month)
          : list
            ? await records(list)
            : ask.kind === "court"
              ? await court(ask.q)
              : ask.kind === "office" || ask.kind === "consulate" || ask.kind === "wages" || ask.kind === "premium"
                ? await answerNamed(ask.kind, ask.q)
                : ask.kind === "tps"
                  ? await tps()
                  : ask.kind === "refusals"
                    ? await refusals()
                    : nvcAnswer((await doc<{ readings?: NvcReadingLike[] }>("nvc_timeframes"))?.readings?.[0] ?? null);
    return NextResponse.json({ answer }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    softFail(`telegram-lookup.${ask.kind}`, null)(error);
    return NextResponse.json({ error: "The figures couldn't be read just now." }, { status: 503 });
  }
}
