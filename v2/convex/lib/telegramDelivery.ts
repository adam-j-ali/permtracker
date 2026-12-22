/**
 * The one way a Telegram message leaves (convex/telegramSend.ts), and the bot's other calls (convex/telegramSetup.ts,
 * the link routes). Telegram's Bot API over fetch, so it runs in Convex's own runtime.
 *
 * The token sits in the request's path (Telegram's design), so nothing here ever logs a URL, and an error carries
 * only the method, the status and Telegram's own description.
 *
 * A send's answer is sorted into what the caller does next:
 * - "sent": Telegram took it.
 * - "gone": the person blocked the bot, deleted their account, or the chat doesn't exist (403, or a 400 naming the
 *   chat). Close that chat's follows; trying again can't help.
 * - "failed": anything else, a moment's outage or Telegram's flood limit (429, with `retryAfter` in seconds). Put the
 *   claim back for the next check.
 */
import type { ActionCtx } from "../_generated/server";
import { internal } from "../_generated/api";
import { recordError } from "./errorRecording";
import { answerEntities, type UnderlineEntity } from "./telegramFigures";
import { keyboardFor, type TelegramMessage } from "./telegramWords";

const API = "https://api.telegram.org";
/** A request Telegram hasn't answered in this long is treated as failed, and tried again at the next check. */
const TIMEOUT_MS = 10_000;

/** The bot's token, or null before the owner has set it. */
export function telegramToken(): string | null {
  const t = process.env.TELEGRAM_BOT_TOKEN?.trim();
  return t ? t : null;
}

/**
 * The webhook's secret header value, derived from the token so the owner sets one thing only: an HMAC of a fixed
 * label keyed by the token, as hex (Telegram allows A-Z, a-z, 0-9, _ and -, up to 256 characters). A new token makes
 * a new secret, and the daily setup run points the webhook at it.
 */
export async function webhookSecret(token: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(token), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode("permtracker-telegram-webhook"));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** A Telegram chat ID as this site stores it: digits, a leading minus for a group, at most 52 bits. */
export function chatIdOk(id: string): boolean {
  return /^-?\d{1,16}$/.test(id) && Number.isSafeInteger(Number(id));
}

export interface TelegramAnswer {
  ok: boolean;
  status: number;
  result?: unknown;
  description?: string;
  retryAfter?: number;
}

/** One Bot API call. Never throws: a network failure or a timeout is an answer with status 0. */
export async function callTelegram(token: string, method: string, body: Record<string, unknown> = {}): Promise<TelegramAnswer> {
  let res: Response;
  try {
    res = await fetch(`${API}/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return { ok: false, status: 0, description: "Telegram didn't answer" };
  }
  const json = (await res.json().catch(() => null)) as {
    ok?: boolean;
    result?: unknown;
    description?: string;
    parameters?: { retry_after?: number };
  } | null;
  return {
    ok: res.ok && json?.ok === true,
    status: res.status,
    result: json?.result,
    description: typeof json?.description === "string" ? json.description.slice(0, 200) : undefined,
    retryAfter: typeof json?.parameters?.retry_after === "number" ? json.parameters.retry_after : undefined,
  };
}

export type TelegramOutcome = { outcome: "sent" } | { outcome: "gone" } | { outcome: "failed"; error: Error; retryAfter?: number };

/** A 400 that names the chat itself: no use trying that chat again. */
const GONE_400 = /chat not found|user is deactivated|bot was blocked|peer_id_invalid|bot can't initiate/i;

/**
 * Send one message to one chat: its text, link previews off, and its buttons when it has a page (`keyboardFor`: a
 * decision's rating buttons and review form, then the page). A bare string is a reply in the chat, with no button.
 */
/** A message written in Telegram's HTML (the day message: bold headings, pages by name), every text part escaped. */
export interface TelegramHtml {
  text: string;
  html: true;
}

/** An alert's answer, underlined; a reply in the chat and a message in HTML carry none here. */
function underlined(m: { text: string } | TelegramMessage): { entities?: UnderlineEntity[] } {
  const entities = "url" in m ? answerEntities(m.text, m.figures) : [];
  return entities.length ? { entities } : {};
}

export async function sendTelegram(token: string, chatId: string, message: TelegramMessage | TelegramHtml | string): Promise<TelegramOutcome> {
  if (!chatIdOk(chatId)) return { outcome: "gone" };
  const m = typeof message === "string" ? { text: message } : message;
  const a = await callTelegram(token, "sendMessage", {
    chat_id: Number(chatId),
    text: m.text,
    ...("html" in m && m.html ? { parse_mode: "HTML" } : {}),
    ...underlined(m),
    link_preview_options: { is_disabled: true },
    ...("url" in m ? { reply_markup: { inline_keyboard: keyboardFor(m) } } : {}),
  });
  if (a.ok) return { outcome: "sent" };
  if (a.status === 403 || (a.status === 400 && GONE_400.test(a.description ?? ""))) return { outcome: "gone" };
  return { outcome: "failed", error: new Error(`Telegram sendMessage: ${a.status} ${a.description ?? ""}`.trim()), retryAfter: a.retryAfter };
}

/**
 * The bot's username, for the t.me link: TELEGRAM_BOT_USERNAME when set, else Telegram's own answer to getMe,
 * remembered while this copy of the code runs. Null when the token is missing or wrong.
 */
const names = new Map<string, string>();
export async function botUsername(token: string): Promise<string | null> {
  const set = process.env.TELEGRAM_BOT_USERNAME?.trim().replace(/^@/, "");
  if (set && /^[A-Za-z0-9_]{5,32}$/.test(set)) return set;
  const known = names.get(token);
  if (known) return known;
  const a = await callTelegram(token, "getMe");
  const name = a.ok ? (a.result as { username?: unknown } | undefined)?.username : undefined;
  if (typeof name !== "string" || !/^[A-Za-z0-9_]{5,32}$/.test(name)) return null;
  names.set(token, name);
  return name;
}

/**
 * The token, or null with the owner told once a day: a deployment with the switch on and no token sends nothing,
 * and nobody would know.
 */
export async function tokenReady(ctx: ActionCtx, where: string): Promise<string | null> {
  const token = telegramToken();
  if (token) return token;
  if (await ctx.runMutation(internal.systemErrors.claimDailyAlarm, { key: "telegram.tokenMissing" })) {
    await recordError(ctx, "action", where, new Error("TELEGRAM_BOT_TOKEN is not set, so no Telegram alert goes out"));
  }
  return null;
}
