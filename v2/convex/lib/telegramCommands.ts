/**
 * Every command the Telegram bot answers, in one list: the webhook's reader answers exactly these
 * (`readUpdate` in convex/lib/telegramRoutes.ts, whose table is keyed by them), and the bot's menu shows each with a
 * description (`setMyCommands` in convex/telegramSetup.ts). A command added to one and not the other fails the
 * typecheck and convex/__tests__/telegramCommands.test.ts.
 *
 * In menu order: the follows first, then the figures, then the rest. `menu: null` keeps a command off the menu:
 * /start arrives with the one-time code when the site's link opens the chat, and /employer answers only with how to
 * follow an employer from its page, since the chat can't look an employer up.
 *
 * Telegram's limits (Bot API, BotCommand and setMyCommands, read Dec 8 2026): a command is 1 to 32 lowercase
 * letters, digits or underscores; a description is 1 to 256 characters; a menu holds at most 100 commands.
 */

export const BOT_COMMANDS = [
  { command: "case", menu: "Follow a DOL case: /case and its number" },
  { command: "uscis", menu: "Follow a USCIS receipt: /uscis and its number" },
  { command: "block", menu: "Follow a receipt block: /block IOE09366, or one form's cases: /block IOE09366 I-485" },
  { command: "bulletin", menu: "Follow a visa bulletin line: /bulletin EB-2 India" },
  { command: "queue", menu: "Hear when DOL's queue reaches your month: /queue PERM 2025-11" },
  { command: "today", menu: "The day's figures now. Add parts: /today uscis perm" },
  { command: "daily", menu: "The day's figures each evening. /daily off, /daily +lca, /daily -pwd" },
  { command: "list", menu: "What this chat follows" },
  { command: "help", menu: "How to follow a case, a receipt, a block, a bulletin line or a queue" },
  { command: "stop", menu: "Stop every alert in this chat" },
  { command: "start", menu: null },
  { command: "employer", menu: null },
] as const satisfies readonly { command: string; menu: string | null }[];

export type BotCommandName = (typeof BOT_COMMANDS)[number]["command"];

/** The bot's menu, as setMyCommands takes it. */
export const MENU_COMMANDS: { command: BotCommandName; description: string }[] = BOT_COMMANDS.flatMap((c) =>
  c.menu === null ? [] : [{ command: c.command, description: c.menu }],
);
