/**
 * The Telegram bot's lookups (/office, /nvc, /consulate): which place the chat's words name, and its figures worded
 * from the same readings its page prints (src/lib/telegramLookup.ts). Convex asks with the site's shared secret, as it
 * asks /api/telegram-daily, after charging the chat and the lookups' own day's pool (convex/telegramLookup.ts), and
 * sends the answer. It reads, never writes.
 *
 * The secret first, then the body's shape (a known kind, words of at most LOOKUP_WORDS_MAX characters), before any
 * read. A reading the answer needs that fails answers 503, so the bot says it couldn't be read, never "no such
 * place"; a reading it can do without (people's reports, an office's own family-based time) is left out instead.
 */

import { NextResponse } from "next/server";

import { LOOKUP_KINDS, LOOKUP_WORDS_MAX, type LookupKind } from "@convex/lib/telegramLookup";
import { getConsularIndex } from "@/lib/db/consularPosts";
import { postNiv, type PostNiv } from "@/lib/db/nivIssuances";
import { doc } from "@/lib/db/publicData";
import { getOfficeSummary } from "@/lib/db/reportedSummary";
import { getI485OfficeQuarters, getN400OfficeQuarters } from "@/lib/db/uscisQuarterly";
import { getPostedHistory, getUscisPosted } from "@/lib/db/uscisPosted";
import { refusalSummary, refusalsYear } from "@/lib/db/visaRefusals";
import { secretMatches } from "@/lib/secretMatch";
import { easternDay } from "@/lib/time";
import { softFail } from "@/lib/softRead";
import { formAsked, formTimeAnswer, lookUpConsulate, lookUpOffice, nvcAnswer, type ConsulateExtras, type ConsulateRow, type NvcReadingLike, type OfficeReadings } from "@/lib/telegramLookup";
import type { PlaceSummary } from "@/lib/reportedSummary";
import type { OfficeFormRows } from "@/lib/officeFormCounts";
import { isCenter, type UscisOffice } from "@/lib/uscisOffices";
import { topGrounds } from "@/lib/visaRefusals";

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
  if (words.length > LOOKUP_WORDS_MAX || (kind !== "nvc" && !words)) return null;
  return { kind: kind as LookupKind, q: words };
}

/** One office's readings: USCIS's posted times and quarterly file are the answer and throw; the rest it does without. */
async function officeReadings(o: UscisOffice): Promise<OfficeReadings> {
  const [posted, ownPosted, summary, quarters] = await Promise.all([
    getUscisPosted(),
    getPostedHistory("I-485", "131A-FAM", o.code).catch(softFail<[string, number][]>("telegram-lookup.ownPosted", [])),
    getOfficeSummary(o.code).catch(softFail<PlaceSummary | null>("telegram-lookup.summary", null)),
    getI485OfficeQuarters(),
  ]);
  // Citizenship is one extra line: a failed read leaves it out.
  const n400 = isCenter(o) ? null : await getN400OfficeQuarters(o.code).catch(softFail<OfficeFormRows | null>("telegram-lookup.n400", null));
  return { posted, ownPosted, summary, quarters, n400 };
}

/** The lines beside a consulate's scheduling: one that can't be read is left out. */
async function consulateExtras(p: ConsulateRow): Promise<ConsulateExtras> {
  const [niv, refusals] = await Promise.all([
    postNiv(p.key).catch(softFail<PostNiv | null>("telegram-lookup.niv", null)),
    worldwideRefusals().catch(softFail<ConsulateExtras["refusals"]>("telegram-lookup.refusals", null)),
  ]);
  return { niv, refusals };
}

/** State's newest year of refusals, worldwide: the total and the ground with the most immigrant visa findings. */
async function worldwideRefusals(): Promise<ConsulateExtras["refusals"]> {
  const summary = await refusalSummary();
  if (!summary || summary.newest === null) return null;
  const totals = summary.totals[String(summary.newest)];
  if (!totals) return null;
  const top = topGrounds(await refusalsYear(summary.newest), "ivFound", 1)[0];
  return { fy: summary.newest, immigrantFindings: totals.iv_found, top: top ? { code: top.code, found: top.ivFound! } : null };
}

/** "/office I-130": the posted time, and a read that found no posting at all is a failed read, never "no time". */
async function formTime(page: NonNullable<ReturnType<typeof formAsked>>) {
  const posted = await getUscisPosted();
  if (!posted) throw new Error("no USCIS posting could be read");
  return formTimeAnswer(page, posted, easternDay());
}

export async function POST(request: Request): Promise<NextResponse> {
  if (!(await secretMatches(request.headers.get("x-revalidate-secret"), process.env.REVALIDATE_SECRET))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const ask = await readAsk(request);
  if (!ask) return NextResponse.json({ error: "A lookup is a kind and the words naming the place." }, { status: 400 });
  try {
    const form = ask.kind === "office" ? formAsked(ask.q) : null;
    const answer = form
      ? await formTime(form)
      : ask.kind === "office"
        ? await lookUpOffice(ask.q, officeReadings)
        : ask.kind === "consulate"
          ? await lookUpConsulate(ask.q, await getConsularIndex(), consulateExtras)
          : nvcAnswer((await doc<{ readings?: NvcReadingLike[] }>("nvc_timeframes"))?.readings?.[0] ?? null);
    return NextResponse.json({ answer }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    softFail(`telegram-lookup.${ask.kind}`, null)(error);
    return NextResponse.json({ error: "The figures couldn't be read just now." }, { status: 503 });
  }
}
