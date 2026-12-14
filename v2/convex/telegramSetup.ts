import { v } from "convex/values";

import { internalAction } from "./_generated/server";
import { recordError } from "./lib/errorRecording";
import { createLogger } from "./lib/logging";
import { botUsername, callTelegram, tokenReady, webhookSecret } from "./lib/telegramDelivery";
import { menuCommands } from "./lib/telegramCommands";
import { telegramAccountLinkOn } from "./lib/telegramAccount";
import { TELEGRAM_ON } from "../src/lib/alertChannels";

/**
 * Sets the Telegram bot up from its token alone, so the owner's one step is making the bot in Telegram's @BotFather
 * (free) and putting its token in Convex as TELEGRAM_BOT_TOKEN. Run once a day (convex/crons.ts), and by hand the
 * first time: `npx convex run telegramSetup:connect --prod`.
 *
 * It checks the token (getMe), and when the bot's webhook isn't this deployment's `/telegram/webhook` it points it
 * there with the secret header (convex/lib/telegramDelivery.ts `webhookSecret`), asking only for messages and taps on
 * a decision's rating buttons (`ALLOWED_UPDATES`, set again whenever Telegram's copy differs). Every run
 * then sets the bot's menu (every command it answers, convex/lib/telegramCommands.ts) and its descriptions. Nothing
 * while TELEGRAM_ON is off. With it on and no token, the owner hears once a day.
 */

const log = createLogger("TelegramSetup");

export const WEBHOOK_PATH = "/telegram/webhook";
/** What the webhook asks Telegram for: a chat's messages, and taps on a decision's rating buttons. */
export const ALLOWED_UPDATES = ["message", "callback_query"];
const DESCRIPTION =
  "PERM Tracker's alerts in Telegram: a DOL case's status, a USCIS receipt's, a receipt block's news and a visa bulletin line. Send a case number, a receipt, a receipt block or a line such as EB-2 India, or start from an alert on permtracker.app. /list shows what you follow, and /stop stops every alert here.";
const SHORT_DESCRIPTION = "Alerts from PERM Tracker: a case, a receipt, a receipt block or a visa bulletin line.";

export const connect = internalAction({
  args: {},
  returns: v.object({
    ok: v.boolean(),
    username: v.optional(v.string()),
    webhook: v.optional(v.union(v.literal("set"), v.literal("unchanged"))),
    reason: v.optional(v.string()),
  }),
  handler: async (ctx) => {
    if (!TELEGRAM_ON) return { ok: false, reason: "TELEGRAM_ON is off" };
    const token = await tokenReady(ctx, "telegramSetup.connect");
    if (!token) return { ok: false, reason: "no token" };
    const username = await botUsername(token);
    if (!username) {
      await recordError(ctx, "action", "telegramSetup.connect", new Error("Telegram refused the bot token (getMe)"));
      return { ok: false, reason: "token refused" };
    }
    const site = process.env.CONVEX_SITE_URL;
    if (!site) return { ok: false, username, reason: "CONVEX_SITE_URL is not set" };
    const url = `${site.replace(/\/$/, "")}${WEBHOOK_PATH}`;

    const info = await callTelegram(token, "getWebhookInfo");
    const current = info.ok ? (info.result as { url?: unknown; allowed_updates?: unknown } | undefined) : undefined;
    // Pointed again when the address or the kinds of update it asks for differ, so a kind added here reaches Telegram.
    const asks = Array.isArray(current?.allowed_updates) ? current.allowed_updates : [];
    const same = current?.url === url && asks.length === ALLOWED_UPDATES.length && ALLOWED_UPDATES.every((u) => asks.includes(u));
    const webhook = same ? ("unchanged" as const) : ("set" as const);
    if (webhook === "set") {
      const set = await callTelegram(token, "setWebhook", {
        url,
        secret_token: await webhookSecret(token),
        allowed_updates: ALLOWED_UPDATES,
        max_connections: 10,
      });
      if (!set.ok) {
        await recordError(ctx, "action", "telegramSetup.connect", new Error(`Telegram setWebhook: ${set.status} ${set.description ?? ""}`.trim()));
        return { ok: false, username, reason: "setWebhook refused" };
      }
      log.info("Telegram webhook set", { username });
    }
    // The menu (convex/lib/telegramCommands.ts, the commands the webhook answers) and the words shown before Start, on
    // every run, so a change to them reaches Telegram by the next day whether or not the webhook moved. A refusal here
    // costs nothing that matters, so it's only logged.
    for (const [method, body] of [
      // The account commands only while linking is on (convex/lib/telegramCommands.ts).
      ["setMyCommands", { commands: menuCommands(telegramAccountLinkOn()) }],
      ["setMyDescription", { description: DESCRIPTION }],
      ["setMyShortDescription", { short_description: SHORT_DESCRIPTION }],
    ] as const) {
      const a = await callTelegram(token, method, body);
      if (!a.ok) log.error("Telegram setup step refused", { method, status: a.status });
    }
    return { ok: true, username, webhook };
  },
});
