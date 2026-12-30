/**
 * The chat's limits, and the words that go with each one.
 *
 * Every limit on the assistant has to say which limit it hit and what to do
 * next. Silent, each misleads: a reply that hits the output cap stops
 * mid-sentence, a spent web-search quota reads as "no results", a
 * knowledge-search rate limit reads as "try rephrasing", the per-address
 * limit reads as "the AI services didn't respond", and a case query that
 * stops at 100 rows gives no sign it did.
 *
 * Pure functions only, so the route, the tools and the panel share one
 * wording and the tests can pin it.
 */

import { EASTERN_TIMEZONE, MS_PER_HOUR, MS_PER_MINUTE } from "@/lib/time";

import { unseenRequestLine } from "./ownRequests";

/** Tool-using steps allowed in one reply (streamText's stopWhen). */
export const CHAT_MAX_STEPS = 10;

/**
 * Saved turns the chat sends to the model ahead of the session's own: the
 * newest of the conversation, for a session that began after a reload. The
 * summary covers older turns. Read by useChatWithPersistence and the route.
 */
export const HISTORY_FOR_MODEL = 20;

/**
 * Output tokens per reply. 8,000 sits well under every model's own output
 * limit in the chain (Gemini's 65,536, read from Google's model list on
 * Oct 12 2026). Groq keeps its own lower cap in providers.ts, because its
 * free tier counts the requested maximum against an 8,000 tokens-a-minute
 * budget.
 */
export const CHAT_MAX_OUTPUT_TOKENS = 8000;

/** Why a reply ended early, as the panel shows it. */
export type CutShort = 'length' | 'steps' | 'time';

/**
 * A reply's finish reason, read as a cut. "length" is the output cap. A final
 * step that finished for "tool-calls" means the model still wanted a tool when
 * the step cap ended the loop; an ordinary reply finishes with "stop".
 */
export function cutShortFrom(finishReason: string | undefined): CutShort | undefined {
  if (finishReason === 'length') return 'length';
  if (finishReason === 'tool-calls') return 'steps';
  return undefined;
}

export function cutShortNotice(kind: CutShort, maxSteps: number = CHAT_MAX_STEPS): string {
  if (kind === 'time') return 'This answer ran out of time and stopped partway. Continue picks up where it left off.';
  return kind === 'length'
    ? 'This answer hit the length limit and stopped partway. Continue picks up where it left off.'
    : `The assistant stopped after ${maxSteps} tool steps, its limit for one reply. Continue lets it carry on.`;
}

/** A wait in words: "13 seconds", "2 minutes", "1 hour". Rounded up. */
export function formatWait(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return 'a moment';
  const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`;
  if (ms < MS_PER_MINUTE) return plural(Math.max(1, Math.ceil(ms / 1000)), 'second');
  if (ms < MS_PER_HOUR) return plural(Math.ceil(ms / MS_PER_MINUTE), 'minute');
  return plural(Math.ceil(ms / MS_PER_HOUR), 'hour');
}

/**
 * The rate limiter component's refusal, read off whatever carried it.
 *
 * `@convex-dev/rate-limiter` throws `ConvexError({ kind: "RateLimited", name,
 * retryAfter })`; Convex's HTTP client rethrows it with `.data` attached. When
 * only the text survives (a wrapped or logged error), the same JSON is in the
 * message.
 */
export function rateLimitFrom(error: unknown): { name: string; retryAfterMs: number } | null {
  if (!error || typeof error !== 'object') return null;
  const data = (error as { data?: unknown }).data;
  if (data && typeof data === 'object' && (data as { kind?: unknown }).kind === 'RateLimited') {
    const d = data as { name?: unknown; retryAfter?: unknown };
    return {
      name: typeof d.name === 'string' ? d.name : '',
      retryAfterMs: typeof d.retryAfter === 'number' ? d.retryAfter : 0,
    };
  }
  const message = (error as { message?: unknown }).message;
  if (typeof message !== 'string') return null;
  const match = message.match(/\{[^{}]*"kind"\s*:\s*"RateLimited"[^{}]*\}/);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[0]) as { name?: unknown; retryAfter?: unknown };
    return {
      name: typeof parsed.name === 'string' ? parsed.name : '',
      retryAfterMs: typeof parsed.retryAfter === 'number' ? parsed.retryAfter : 0,
    };
  } catch {
    return null;
  }
}

/** What each per-user limit in convex/rateLimitConfig.ts counts, in words. */
const LIMIT_ACTIONS: Record<string, string> = {
  caseCreate: 'new cases',
  caseUpdate: 'case changes',
  conversationCreate: 'new conversations',
  chatConfirmationIssue: 'proposed changes',
  notificationsMarkAllRead: 'notification changes',
  userCaseOrderSave: 'reorders',
  jobTemplateCreate: 'new templates',
  knowledgeSearch: 'knowledge-base searches',
  pushSubscriptionSave: 'notification setting changes',
};

/**
 * A tool result for a rate-limited call. It carries an `error` key, so the
 * tool cache never stores it, and the confirmation card shows that sentence as
 * it is; `_ai_instruction` tells the model exactly what to say.
 */
export function rateLimitedToolResult(error: unknown, action?: string) {
  const limit = rateLimitFrom(error);
  if (!limit) return null;
  const what = action ?? LIMIT_ACTIONS[limit.name] ?? 'requests';
  const wait = formatWait(limit.retryAfterMs);
  if (limit.name === 'webSearchPerDay') {
    return {
      error: `That's today's web searches used up. They come back in ${wait}.`,
      reason: 'rate_limited' as const,
      retryAfterSeconds: Math.max(1, Math.ceil(limit.retryAfterMs / 1000)),
      _ai_instruction:
        `Tell the person plainly that they've used today's web searches and they come back in ${wait}. ` +
        'Answer from the knowledge base meanwhile. Do not suggest rewording the request.',
    };
  }
  return {
    error: `Too many ${what} in the last minute. Try again in ${wait}.`,
    reason: 'rate_limited' as const,
    retryAfterSeconds: Math.max(1, Math.ceil(limit.retryAfterMs / 1000)),
    _ai_instruction:
      `Tell the person plainly that they've made too many ${what} in a minute and can try again in ${wait}. ` +
      'Do not suggest rewording the request: nothing was wrong with it.',
  };
}

/** Next midnight UTC: when the web-search providers' daily counts reset. */
export function nextUtcMidnight(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
}

/** "8:00 PM EDT": the owner's clock, 12-hour, with the zone. */
export function formatEastern(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: EASTERN_TIMEZONE,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZoneName: 'short',
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('hour')}:${get('minute')} ${get('dayPeriod').toUpperCase()} ${get('timeZoneName')}`;
}

interface WebSearchLike {
  source?: string;
  results?: unknown[];
  answer?: string | null;
  unavailable?: 'quota' | 'error';
}

/**
 * A web search that could not run, as a tool result the model cannot mistake
 * for an empty search. Null for a search that ran (even one with no hits).
 */
export function webSearchUnavailableResult(result: WebSearchLike | null | undefined, now: Date) {
  if (!result || result.source !== 'none') return null;
  if (result.unavailable === 'quota') {
    const resets = nextUtcMidnight(now);
    const local = formatEastern(resets);
    return {
      error: 'Web search is used up for today.',
      reason: 'quota' as const,
      resetsAt: resets.toISOString(),
      resetsAtLocal: local,
      _ai_instruction:
        `Tell the person web search is used up for today and comes back at ${local}. ` +
        'Do not say the search found nothing. Answer from the knowledge base and what you know, and say that is what you did.',
    };
  }
  return {
    error: "Web search didn't answer just now.",
    reason: 'failed' as const,
    _ai_instruction:
      "Tell the person web search didn't answer just now and they can ask again in a minute. " +
      'Do not say the search found nothing. Answer from the knowledge base and what you know, and say that is what you did.',
  };
}

/** "Showing 100 of 340 matching cases." when a case list stopped at its cap. */
export function queryCapNote(totalCount: number | undefined, shown: number): string | undefined {
  if (typeof totalCount !== 'number' || totalCount <= shown) return undefined;
  return `Showing ${shown.toLocaleString('en-US')} of ${totalCount.toLocaleString('en-US')} matching cases.`;
}

/** What to do about a list cut at its cap: the nearest deadlines are the ones asked for, any other cut is said. */
function cutNote(note: string | undefined, shown: number, count: number, sortBy?: string): string {
  if (!note) return '';
  if (sortBy === 'deadline') {
    return `These are the ${shown} with the nearest deadlines. Don't mention how many the list shows unless the person asked for every case.`;
  }
  return (
    `The list stopped at ${shown} of ${count} matching cases. Say "showing ${shown} of ${count}" in your answer, ` +
    'and offer to narrow it (by status, employer or deadline) or point them to the Cases page, which lists every case.'
  );
}

/** How many of the listed cases have a deadline already past (each case's `deadlines` run soonest first). */
const lateCases = (cases: readonly unknown[]) =>
  cases.filter((c) => ((c as { deadlines?: { daysLeft?: number }[] } | null)?.deadlines?.[0]?.daysLeft ?? 0) < 0).length;

/**
 * A case query's result, with a note when the list stopped at its cap.
 * `chatCaseData.queryCases` returns every match in `count` and at most
 * `limit` (default and maximum 100) in `cases`; without the note the model
 * gets the shorter list with nothing telling it to say so. A list asked for by nearest
 * deadline holds the ones that matter first, so its cut isn't worth a sentence; a case
 * whose deadline has passed always is, and the count keeps the model from skipping one.
 */
export function annotateCaseQuery<T>(result: T, sortBy?: string): T & { note?: string; _ai_instruction?: string } {
  type Annotated = T & { note?: string; _ai_instruction?: string };
  if (!result || typeof result !== 'object') return result as Annotated;
  const r = result as { cases?: unknown; count?: unknown; accountTruncated?: unknown };
  if (!Array.isArray(r.cases) || typeof r.count !== 'number') return result as Annotated;
  const note = queryCapNote(r.count, r.cases.length);
  // The account holds more cases than one read covers (convex/lib/userCases.ts
  // reads the newest 5,000), so even `count` leaves the oldest out.
  const accountNote =
    r.accountTruncated === true
      ? "This account holds more cases than one search covers, so the oldest weren't searched."
      : undefined;
  const late = lateCases(r.cases);
  if (!note && !accountNote && late === 0) return result as Annotated;
  const instructions = [
    late > 0
      ? `${late} of the cases listed ${late === 1 ? 'has' : 'have'} a deadline already past (daysLeft below 0). When the question is about deadlines, ` +
        `what's due or what comes first, name ${late === 1 ? 'it' : `all ${late}, the one past the longest first,`} with how many days ago, then the next one ahead.`
      : '',
    cutNote(note, r.cases.length, r.count, sortBy),
    accountNote ? `Also say: "${accountNote}"` : '',
  ].filter(Boolean);
  const said = [note, accountNote].filter(Boolean).join(' ');
  return {
    ...result,
    ...(said ? { note: said } : {}),
    _ai_instruction: instructions.join(' '),
  };
}

/**
 * A search by request for evidence that found none, or that lists the cases without one, with the line that keeps it from
 * reading as a "no" (ownRequests.ts). A count alone carries it too.
 */
export function annotateRequestSearch<T>(result: T, hasRfe: boolean | undefined): T & { _ai_instruction?: string } {
  type Annotated = T & { _ai_instruction?: string };
  const line = unseenRequestLine();
  if (!line || hasRfe === undefined || !result || typeof result !== 'object') return result as Annotated;
  const r = result as { count?: unknown; _ai_instruction?: string };
  if (typeof r.count !== 'number' || (hasRfe && r.count > 0)) return result as Annotated;
  return { ...result, _ai_instruction: [r._ai_instruction, line].filter(Boolean).join(' ') };
}

/**
 * The chat route's per-address refusal (authRateLimit's ip_chat), in the same
 * JSON shape nginx answers with under /api, so the panel reads both one way
 * and can say how long to wait. A bare `{ error: "Too many requests..." }`
 * carries no wait, and the panel would read it as "the AI services didn't
 * respond".
 */
export function chatIpLimitBody(retryAfterMs: number, blocked: boolean) {
  const wait = formatWait(retryAfterMs);
  return {
    error: 'rate_limited' as const,
    message: blocked
      ? `Chat is paused for this network after repeated limits. Try again in ${wait}.`
      : `Too many chat messages from this network in the last minute. Try again in ${wait}.`,
    retryAfter: Math.max(1, Math.ceil(retryAfterMs / 1000)),
  };
}

/**
 * The chat route's per-account refusal (convex/chatQuota.ts), in the same JSON
 * shape as the per-address one, so the panel shows the wait.
 */
export function chatUserLimitBody(retryAfterMs: number, window: 'hour' | 'day') {
  const wait = formatWait(retryAfterMs);
  return {
    error: 'rate_limited' as const,
    message: window === 'day'
      ? `You've reached the chat's daily limit for one account. Try again in ${wait}.`
      : `You've sent a lot of chat messages in the last hour. Try again in ${wait}.`,
    retryAfter: Math.max(1, Math.ceil(retryAfterMs / 1000)),
  };
}

// No claim that the message was saved: the save runs beside the request and
// can fail on its own.
const GENERIC_ERROR = {
  title: 'The assistant couldn’t answer that',
  detail: 'The AI services didn’t respond. Try again in a moment.',
};

/** The service stopped partway: the words above are half an answer, and half a rule can read as the opposite one. */
const CUT_OFF_ERROR = {
  title: 'That answer was cut off',
  detail: 'It isn’t finished, so don’t go by it. Try again in a moment.',
};

/**
 * What the panel shows for a failed turn. The chat transport throws the
 * response body as the message, so a refusal from the route or from nginx
 * arrives as JSON with its own sentence in it; show that sentence. `begun` is
 * whether some of the reply had already arrived.
 */
export function chatErrorText(error: Error | undefined, begun = false): { title: string; detail: string } {
  const text = refusalText(error);
  return begun && text === GENERIC_ERROR ? CUT_OFF_ERROR : text;
}

function refusalText(error: Error | undefined): { title: string; detail: string } {
  if (!error?.message) return GENERIC_ERROR;
  let body: { error?: unknown; message?: unknown } | null = null;
  try {
    const parsed: unknown = JSON.parse(error.message);
    if (parsed && typeof parsed === 'object') body = parsed as { error?: unknown; message?: unknown };
  } catch {
    return GENERIC_ERROR;
  }
  if (!body) return GENERIC_ERROR;
  const code = typeof body.error === 'string' ? body.error : '';
  const message = typeof body.message === 'string' ? body.message : '';
  if (code === 'rate_limited') {
    return { title: 'Slow down for a moment', detail: message || 'Too many messages in a short time. Try again in a minute.' };
  }
  if (code === 'busy') {
    return { title: 'The site is busy', detail: message || 'Try again in a few seconds.' };
  }
  if (code === 'conversation_full') {
    return { title: 'This conversation is full', detail: message || 'Start a new conversation from the history button.' };
  }
  if (code === 'message_too_long') {
    return { title: 'That message is too long', detail: message || 'Shorten it and send again.' };
  }
  if (code === 'Unauthorized' || code === 'Authentication error') {
    return { title: 'You’re signed out', detail: 'Sign in again, then send your message.' };
  }
  // A sentence from the route ("All AI providers are currently unavailable...").
  if (message) return { title: GENERIC_ERROR.title, detail: message };
  if (code.includes(' ')) return { title: GENERIC_ERROR.title, detail: code };
  return GENERIC_ERROR;
}
