/**
 * Every command the Telegram bot answers, in one list: the webhook's reader answers exactly these
 * (`readUpdate` in convex/lib/telegramRoutes.ts, whose table is keyed by them), and the bot's menu shows each with a
 * description (`setMyCommands` in convex/telegramSetup.ts). A command added to one and not the other fails the
 * typecheck and convex/__tests__/telegramCommands.test.ts.
 *
 * In menu order: the follows first, then the figures (the day's, then one place's), then the rest. `menu: null` keeps a command off the menu:
 * /start arrives with the one-time code when the site's link opens the chat, and /employer answers only with how to
 * follow an employer from its page, since the chat can't look an employer up.
 *
 * Telegram's limits (Bot API, BotCommand and setMyCommands, read Dec 8 2026): a command is 1 to 32 lowercase
 * letters, digits or underscores; a description is 1 to 256 characters; a menu holds at most 100 commands.
 */

export const BOT_COMMANDS = [
  { command: "case", menu: "Follow a DOL case: /case and its number" },
  { command: "uscis", menu: "Follow a USCIS receipt: /uscis and its number, its form if you like" },
  { command: "block", menu: "Follow a receipt block: /block IOE09366, or one form's cases: /block IOE09366 I-485" },
  { command: "bulletin", menu: "Follow a visa bulletin line: /bulletin EB-2 India" },
  { command: "queue", menu: "Hear when DOL's queue reaches your month: /queue PERM 2025-11" },
  { command: "month", menu: "Hear when USCIS reaches the month you filed: /month I-485 2025-11", filingMonth: true },
  { command: "today", menu: "The day's figures now. Add parts: /today uscis perm" },
  { command: "daily", menu: "The day's figures each evening. /daily off, /daily +lca, /daily -pwd" },
  { command: "office", menu: "A USCIS office's times: /office Hartford. A form's posted time: /office I-130" },
  { command: "nvc", menu: "Where the National Visa Center is this week" },
  { command: "consulate", menu: "Where NVC is scheduling interviews at a consulate: /consulate Mumbai" },
  { command: "wages", menu: "DOL's four wage levels: /wages software developer in Austin" },
  { command: "premium", menu: "A form's premium processing clock: /premium I-140" },
  { command: "h1b", menu: "When six years of H-1B end and the last day to file the PERM: /h1b 2023-03-01" },
  { command: "approvals", menu: "How many USCIS approved, and which filing months: /approvals I-485" },
  { command: "court", menu: "An immigration court's cases waiting and its typical wait: /court Miami" },
  { command: "records", menu: "A month of ICE detention, border encounters or layoffs: /records layoffs October" },
  { command: "tps", menu: "TPS applications waiting and USCIS's typical time" },
  { command: "refusals", menu: "The top grounds visas were refused on" },
  { command: "list", menu: "What this chat follows. Narrow or sort it: /list receipts approved, /list newest" },
  { command: "mine", menu: "Your account's road and alerts, once this chat is linked", account: true },
  { command: "link", menu: "Link this chat to your account: /link and the code from Settings", account: true },
  { command: "unlink", menu: "Unlink this chat from your account", account: true },
  { command: "help", menu: "How to follow a case, a receipt, a block, a bulletin line or a queue" },
  { command: "stop", menu: "Stop one alert: /stop and its number. /stop alone stops them all" },
  { command: "start", menu: null },
  { command: "employer", menu: null },
] as const satisfies readonly { command: string; menu: string | null; account?: true; filingMonth?: true }[];

export type BotCommandName = (typeof BOT_COMMANDS)[number]["command"];

/**
 * The bot's menu, as setMyCommands takes it. The account commands (`account: true`, convex/telegramAccount.ts) are in
 * it only while linking is on (convex/lib/telegramAccount.ts `telegramAccountLinkOn`), and /month only while its switch
 * is (convex/lib/monthAlerts.ts `telegramMonthOpen`); the reader answers them always.
 */
export function menuCommands(on: { account: boolean; month: boolean }): { command: BotCommandName; description: string }[] {
  return BOT_COMMANDS.flatMap((c) =>
    c.menu === null || ("account" in c && !on.account) || ("filingMonth" in c && !on.month) ? [] : [{ command: c.command, description: c.menu }],
  );
}

/** The menu while both are off. */
export const MENU_COMMANDS = menuCommands({ account: false, month: false });
