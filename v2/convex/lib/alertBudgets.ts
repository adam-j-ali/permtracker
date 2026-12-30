/**
 * Every daily email budget in one table, and the record of refusals.
 *
 * The Resend arithmetic in convex/caseAlerts.ts is the argument; these are
 * the numbers it argues about, kept once so the senders that enforce them and
 * the admin panel that reports them cannot disagree. Every pool is GLOBAL,
 * keyed on the literal "all", over a rolling 24 hours.
 *
 * Following an employer claimed no new line: its confirmations draw from the
 * case confirmations' pool and its alerts from the case alerts' pool.
 *
 * A REFUSAL IS THE UPGRADE SIGNAL. The free Resend plan caps the account at
 * 100 a day. A full CONFIRMATION pool queues the request
 * (convex/confirmationQueue.ts, sent while Resend's own count leaves room);
 * `noteQueued` counts those and `noteRefusal` counts the people who got no
 * email at all, per pool per Eastern day, so the admin panel can say "this
 * pool queued 15 and turned away 0 this week". The first of each emails the
 * admin that day.
 */
import type { MutationCtx } from "../_generated/server";
import { scaled } from "./emailAllowance";
import { easternDay, MS_PER_DAY, MS_PER_HOUR, MS_PER_MINUTE } from "./time";

/**
 * Per-kind bounds against abuse, not shares of Resend's 100: that is guarded
 * once, by what was actually sent (convex/lib/emailLimits.ts), and a full pool
 * queues rather than refuses (convex/confirmationQueue.ts). Each is set well
 * above measured real demand, so ordinary growth in sign-ups never meets it.
 */
export const BUDGETS = {
  caseConfirm: { key: "case_subscribe_global", limit: 60, label: "Case and employer confirmations" },
  caseAlert: { key: "case_alert_global", limit: 60, label: "Case and employer alerts" },
  queueConfirm: { key: "queue_subscribe_global", limit: 40, label: "Queue alert confirmations" },
  bulletinConfirm: { key: "bulletin_subscribe_global", limit: 30, label: "Bulletin alert confirmations" },
  bulletinAlert: { key: "bulletin_alert_global", limit: 40, label: "Bulletin alerts" },
  prefsLink: { key: "prefs_link_global", limit: 20, label: "Preference-page links" },
  /** The weekly digest signed up for on its own (convex/digestSignup.ts), with no alert attached. */
  digestConfirm: { key: "digest_subscribe_global", limit: 20, label: "Digest confirmations" },
  /**
   * A law firm claiming its page (convex/firmClaims.ts): the confirmation
   * link and edit links. Rare by nature, so the bound is low. The emails an
   * admin's click sends (a claim approved, changes published or declined, one
   * per decision) and the admin's own "waiting for review" note (one a day)
   * go through `sendOrQueue` without drawing on this pool.
   */
  firmClaim: { key: "firm_claim_global", limit: 10, label: "Firm page claims" },
  /**
   * The one email a paused webhook endpoint's owner gets
   * (convex/webhookDelivery.ts). One per pause, and a pause takes 24 hours of
   * failures, so the bound is low.
   */
  webhookPause: { key: "webhook_pause_global", limit: 20, label: "Webhook pause notices" },
  /**
   * Mail sent to permtracker.app addresses, forwarded to the owner's inbox
   * (convex/supportEmail.ts). A stranger decides how much arrives, so it has
   * a bound like any form. Past it a message is still stored, and the admin
   * page lists it; only the forward waits.
   */
  supportForward: { key: "support_forward_global", limit: 30, label: "Support mail forwards" },
  /**
   * The email telling a wage request's subscriber about a PERM application
   * that may be theirs (convex/pipelineMatches.ts). At most three per wage
   * request, ever, and only for PERM jobs' wage requests someone watches, so
   * the bound sits well above what it can need.
   */
  pipelineMatch: { key: "pipeline_match_global", limit: 20, label: "Possible PERM matches" },
  /**
   * The email asking an alert subscriber without an account to accept a policy change (convex/policyConsent.ts).
   * Sent only when the owner runs the sweep by hand after a version bump, never scheduled, so the bound spreads a
   * change over days instead of spending the day's mail in one burst.
   */
  policyNotice: { key: "policy_notice_global", limit: 20, label: "Policy change notices" },
  /**
   * The one email asking a case's second person to confirm its deadline reminders (convex/reminderRecipients.ts).
   * An account sets it off for an address it types, so each account also has its own daily cap
   * (REMINDER_INVITES_PER_ACCOUNT below).
   */
  reminderInvite: { key: "reminder_invite_global", limit: 20, label: "Second-person reminder invitations" },
  /**
   * The daily deadline reminders a confirmed second person gets for one case (convex/reminderRecipients.ts), sent
   * by the daily reminder run beside the owner's own digest. At most one a day per confirmed recipient.
   */
  reminderCopy: { key: "reminder_copy_global", limit: 40, label: "Second-person deadline reminders" },
  /**
   * The email inviting a client to see a case an account keeps for them (convex/clientCaseLinks.ts): one per
   * invitation, and one more if the account sends it again. An account sets it off for an address it types, so each
   * account also has its own daily cap (CLIENT_INVITES_PER_ACCOUNT below).
   */
  clientInvite: { key: "client_invite_global", limit: 30, label: "Client case invitations" },
  /** The email telling a client their firm asked for something (convex/clientAsks.ts), once a day for a shared case at most. */
  clientAsk: { key: "client_ask_global", limit: 40, label: "Requests to clients" },
  /** The email inviting a colleague to a firm's team (convex/team.ts), under each account's own daily cap (TEAM_INVITES_PER_ACCOUNT). */
  teamInvite: { key: "team_invite_global", limit: 20, label: "Team invitations" },
  /** Confirmations for the USCIS receipt tracking beta (convex/uscisAlerts.ts). */
  uscisConfirm: { key: "uscis_subscribe_global", limit: 30, label: "USCIS receipt confirmations" },
  /**
   * The tracking beta's change emails (convex/uscisAlerts.ts): one per address per check, naming every receipt of
   * the address that moved. The beta watches 2,000 receipts at most, and USCIS moves a few percent of them a night.
   * A spent pool leaves the receipts owed an email, and the next run sends them.
   */
  uscisAlert: { key: "uscis_alert_global", limit: 60, label: "USCIS receipt alerts" },
  /**
   * The day-7 email (convex/daySevenEmail.ts): once per account, on the day a week after it was made. A day's
   * sign-ups, so the bound sits well above them; a spent pool leaves the rest of that day's accounts without it.
   */
  daySeven: { key: "day_seven_global", limit: 60, label: "Day-7 emails" },
  /**
   * The check-in note (convex/checkInEmail.ts): about every 60 days to each active account, Tuesday to Thursday, at
   * most CHECK_IN_PER_DAY (40, convex/lib/checkIn.ts) a run. The pool counts a rolling 24 hours and the runs are a day
   * apart to the minute, so it holds two runs' worth: at 40, a full Tuesday would leave Wednesday nothing. A spent
   * pool stops the run and leaves the rest for the next.
   */
  checkIn: { key: "check_in_global", limit: 80, label: "Check-in notes" },
  /** What's new since an older account joined (convex/whatsNewEmail.ts): once per account, run by hand. A spent pool waits. */
  whatsNew: { key: "whats_new_global", limit: 10, label: "What's-new emails" },
  /**
   * The day's one email of case changes to an account that manages cases (convex/caseDayEmail.ts): one an account a
   * day, and only on a day DOL or USCIS moved one. A spent pool leaves the changes waiting for the next day's run.
   */
  caseDay: { key: "case_day_global", limit: 40, label: "Daily case updates" },
  /**
   * The premium processing reminders (convex/premiumReminders.ts): one on the day USCIS must act on a premium I-140,
   * one if that day passes with no decision or evidence request on the case. One per case per event, and only cases
   * with premium processing, so a day's need is a handful; a spent pool leaves the rest owed, and the next day's run
   * sends a refund still owed (the premium day itself can't wait).
   */
  premiumReminder: { key: "premium_reminder_global", limit: 30, label: "Premium processing reminders" },
  /**
   * The inquiry reminder (convex/inquiryReminders.ts): one email an account a day, naming each step USCIS takes a
   * question about from that day. A new USCIS posting can bring many days at once, so a spent pool leaves the rest
   * unmarked and the next day's run sends them.
   */
  inquiryReminder: { key: "inquiry_reminder_global", limit: 40, label: "Inquiry reminders" },
  /**
   * Confirmations for following a USCIS form's filing month (convex/monthAlerts.ts), a form anyone can post to with
   * any address: the bound the address cooldown and the connection's hourly share can't give.
   */
  monthConfirm: { key: "month_subscribe_global", limit: 30, label: "Filing month confirmations" },
  /**
   * The one email each filing month follow gets when USCIS reaches its month (convex/monthAlerts.ts). A month reached
   * answers every follow of it at once, so a spent pool leaves the rest owed, and the next sample load sends them.
   */
  monthAlert: { key: "month_alert_global", limit: 60, label: "Filing month alerts" },
  /**
   * The one email each consulate month follow gets when State's scheduling table reaches its month
   * (convex/monthAlerts.ts). State updates the table about once a month and one update can answer many follows, so it's
   * apart from the filing months' pool; a spent pool leaves the rest owed for the next daily send of the table.
   */
  consulateAlert: { key: "consulate_alert_global", limit: 60, label: "Consulate month alerts" },
  /**
   * Confirmations for following USCIS's posted processing time for a form or a field office, or a consulate's visa
   * interview wait (convex/postedAlerts.ts),
   * a form anyone can post to with any address: the bound the address cooldown and the connection's hourly share
   * can't give.
   */
  postedConfirm: { key: "posted_subscribe_global", limit: 30, label: "Posted time and visa wait confirmations" },
  /**
   * The email a posted time or visa wait follow gets when its figure changes (convex/postedAlerts.ts): one per
   * address per posting, naming every follow of the address that changed. USCIS posts about once a month, so one
   * posting answers every follow at once; a spent pool leaves the rest owed, and the next run sends them.
   */
  postedAlert: { key: "posted_alert_global", limit: 60, label: "Posted time and visa wait alerts" },
  /** Confirmations for following policy changes (convex/policyAlerts.ts), a form anyone can post to with any address. */
  policyConfirm: { key: "policy_subscribe_global", limit: 30, label: "Policy alert confirmations" },
  /**
   * The email a policy follow gets when a change it follows is recorded (convex/policyAlerts.ts): one an address a day
   * at most. An item answers every follow of its kind at once; a spent pool leaves the rest owed for the next run.
   */
  policyAlert: { key: "policy_alert_global", limit: 60, label: "Policy alerts" },
  /** The one reminder to confirm an alert (convex/confirmReminder.ts). A spent pool leaves the rest without one. */
  confirmReminder: { key: "confirm_reminder_global", limit: 30, label: "Reminders to confirm" },
  /**
   * Sign-in and password-reset codes (convex/authMail.ts). Not list mail: these
   * are the emails whose absence locks someone out, so the pool sits above the
   * busiest measured day instead of inside the list ledger's remainder. See the
   * ledger in convex/caseAlerts.ts.
   */
  authMail: { key: "auth_mail_global", limit: 80, label: "Sign-in and reset codes" },
} as const;

/** The list-mail pools: everything but sign-in codes. */
export const LIST_MAIL_POOLS = [
  "caseConfirm",
  "caseAlert",
  "queueConfirm",
  "bulletinConfirm",
  "bulletinAlert",
  "prefsLink",
  "digestConfirm",
  "firmClaim",
  "webhookPause",
  "supportForward",
  "pipelineMatch",
  "policyNotice",
  "reminderInvite",
  "reminderCopy",
  "clientInvite",
  "clientAsk",
  "teamInvite",
  "uscisConfirm",
  "uscisAlert",
  "daySeven",
  "checkIn",
  "whatsNew",
  "premiumReminder",
  "caseDay",
  "inquiryReminder",
  "monthConfirm",
  "monthAlert",
  "consulateAlert",
  "postedConfirm",
  "postedAlert",
  "policyConfirm",
  "policyAlert",
  "confirmReminder",
] as const satisfies readonly (keyof typeof BUDGETS)[];

/**
 * Browser notifications for a USCIS receipt or a receipt block (convex/uscisPushAlerts.ts, convex/blockPushAlerts.ts).
 * A push costs nothing to send and spends no email, so these bound the tables and a flood, never Resend: new
 * subscriptions a day across every browser (the global key nobody can rotate around), each connection's hourly
 * share, what one browser may follow, and how many notifications one run sends.
 */
export const PUSH_BUDGETS = {
  receiptSubscribe: { key: "uscis-push-subscribe-global", limit: 1000, label: "Browser notifications for receipts" },
  blockSubscribe: { key: "block-push-subscribe-global", limit: 1000, label: "Browser notifications for receipt blocks" },
  queueSubscribe: { key: "queue-push-subscribe-global", limit: 1000, label: "Browser notifications for DOL's queue" },
  employerSubscribe: { key: "employer-push-subscribe-global", limit: 1000, label: "Browser notifications for employers" },
  followSubscribe: { key: "follow-push-subscribe-global", limit: 1000, label: "Browser notifications for months, posted times and policy" },
} as const;
export const PUSH_SUBSCRIBE_IP_LIMIT = { limit: 20, windowMs: MS_PER_HOUR };
export const RECEIPTS_PER_BROWSER = 25;
export const BLOCKS_PER_BROWSER = 25;
/** One filing month for each of DOL's three queues, as one email address holds. */
export const QUEUES_PER_BROWSER = 3;
export const EMPLOYERS_PER_BROWSER = 25;
export const PUSH_SEND_CAP = 500;

export function pushWindowFor(name: keyof typeof PUSH_BUDGETS): { limit: number; windowMs: number } {
  return { limit: PUSH_BUDGETS[name].limit, windowMs: MS_PER_DAY };
}

/**
 * Telegram messages (convex/telegramAlerts.ts, convex/telegramSend.ts). A message costs nothing and spends no email,
 * but Telegram holds a bot to about 30 messages a second and one a second to a chat, and a stranger can write to the
 * bot. So every message, alert or reply, is charged against the day's sends before it goes; new links have their own
 * day; each connection gets an hourly share of links; a chat gets a few replies an hour, and follows a bounded number
 * of things.
 */
export const TELEGRAM_BUDGETS = {
  send: { key: "telegram-send-global", limit: 2000, label: "Telegram messages" },
  link: { key: "telegram-link-global", limit: 1000, label: "New Telegram links" },
  // The evening message (/daily) has its own pool, so a busy evening never spends what the case alerts need.
  daily: { key: "telegram-daily-global", limit: 1000, label: "Telegram evening messages" },
  // The day's figures asked for at once (/today, /daily now): each asks the site's /api/telegram-daily and sends one
  // message, so it has its own pool too, and a stranger asking from many chats can't spend the evening's.
  dailyNow: { key: "telegram-daily-now-global", limit: 500, label: "Telegram figures on request" },
  // A place looked up (/office, /nvc, /consulate): each asks the site's /api/telegram-lookup and sends one message, so
  // it has its own pool, and a stranger asking from many chats can't spend the alerts' or the day's figures'.
  lookup: { key: "telegram-lookup-global", limit: 500, label: "Telegram lookups" },
} as const;
/** /today a chat may ask an hour: a spot check now and then, never a feed. */
export const TELEGRAM_DAILY_NOW_CHAT_LIMIT = { limit: 6, windowMs: MS_PER_HOUR };
/** Places a chat may look up an hour: a person checking a few offices or consulates, never a scrape of the list. */
export const TELEGRAM_LOOKUP_CHAT_LIMIT = { limit: 12, windowMs: MS_PER_HOUR };
/**
 * Taps on a decision message's rating buttons (convex/alertRatings.ts `saveTelegramRating`). A tap's answer is no
 * message, so it spends no send pool; these bound the writes instead: a chat's hourly share, then a day's ratings
 * across every chat, the global cap no number of chats can rotate around.
 */
export const TELEGRAM_CHAT_RATING_LIMIT = { limit: 10, windowMs: MS_PER_HOUR };
export const TELEGRAM_RATINGS_DAY = { key: "telegram-rating-global", limit: 500, windowMs: MS_PER_DAY };
export const TELEGRAM_LINK_IP_LIMIT = { limit: 20, windowMs: MS_PER_HOUR };
export const TELEGRAM_CHAT_REPLY_LIMIT = { limit: 10, windowMs: MS_PER_HOUR };
/** Follows a chat may start by sending a number or a line to the bot, an hour: a form's link has its per-address share. */
export const TELEGRAM_CHAT_FOLLOW_LIMIT = { limit: 20, windowMs: MS_PER_HOUR };
export const FOLLOWS_PER_CHAT = 25;
/** One-time codes an account may make in Settings to link a Telegram chat (convex/telegramAccount.ts), an hour. */
export const TELEGRAM_ACCOUNT_CODE_LIMIT = { limit: 5, windowMs: MS_PER_HOUR };
/** Codes a chat may try (a Start from the link, or /link and the code), an hour: a wrong guess costs one. */
export const TELEGRAM_CHAT_LINK_LIMIT = { limit: 5, windowMs: MS_PER_HOUR };
/** Messages one run sends; the rest wait for the next check, as the browser notifications' do. */
export const TELEGRAM_SEND_CAP = 500;

export function telegramWindowFor(name: keyof typeof TELEGRAM_BUDGETS): { limit: number; windowMs: number } {
  return { limit: TELEGRAM_BUDGETS[name].limit, windowMs: MS_PER_DAY };
}

/**
 * A typed receipt's last status in the Chrome extension's popup (convex/extensionLink.ts `lookUpReceipt`,
 * src/app/api/extension/receipt/route.ts). The receipt page answers the same question behind Cloudflare's check and
 * nginx's limits, so the sample can't be read out number by number (plan section H); the popup has neither, so it
 * answers only a signed-in account, under two limits charged before the sample is read:
 *
 * - 50 a day for each account (the last 24 hours, in the rate-limit table, whose rows go after a day). A person
 *   checks their own few receipts, and their saved ones come with the account and cost nothing here; an office
 *   checking a morning's clients stays well inside it. Reading out one block of 10,000 numbers would take an account
 *   200 days.
 * - 5,000 a day across every account (one counter per Eastern day): 100 accounts at their full day, far above what a
 *   popup that isn't in the Chrome Web Store yet will see, and a ceiling no number of fresh accounts can rotate
 *   around.
 */
export const EXTENSION_RECEIPTS_PER_ACCOUNT = { limit: 50, windowMs: MS_PER_DAY };
export const EXTENSION_RECEIPTS_DAILY_MAX = 5000;
/** The rate-limit table's action for the per-account share. */
export const EXTENSION_RECEIPTS_ACTION = "extension_receipt";

/**
 * Invitations one account may send a day, for every case together: enough to set up a few cases, too few to use the
 * form to mail strangers. The global pool above bounds the day whatever the accounts do.
 */
export const REMINDER_INVITES_PER_ACCOUNT = { limit: 5, windowMs: MS_PER_DAY };

/**
 * Client invitations one account may send a day, for every case together, a second send of one counting too: enough
 * for a firm to share a morning's cases, too few to use the form to mail strangers. The global pool above bounds the
 * day whatever the accounts do.
 */
export const CLIENT_INVITES_PER_ACCOUNT = { limit: 10, windowMs: MS_PER_DAY };

/** Team invitations one account may send a day, a second send of one counting too: a whole team, and one round more. */
export const TEAM_INVITES_PER_ACCOUNT = { limit: 15, windowMs: MS_PER_DAY };

/** Codes to one address, whatever kind: enough for a few resends, not a flood. */
export const AUTH_MAIL_ADDRESS_KEY = "auth_mail_address";
export const AUTH_MAIL_PER_ADDRESS = { limit: 5, windowMs: MS_PER_HOUR };

/**
 * Minimum gap between confirmation emails to one address, for every alert
 * kind. It stops one address being mailed repeatedly. It does NOT stop a
 * caller cycling through many addresses, because a first-time address has no
 * previous send to compare against: the per-caller limit below and the global
 * pools above handle that.
 */
export const CONFIRMATION_COOLDOWN_MS = 10 * MS_PER_MINUTE;

/**
 * Per-caller ceiling on subscribe attempts, for every alert kind: 30 an hour,
 * so an office or a family behind one address can follow several things. The
 * identifier is the caller IP the HTTP route reports, which can be spoofed;
 * the global pools bound the mail whatever it says.
 */
export const SUBSCRIBE_IP_LIMIT = { limit: 30, windowMs: MS_PER_HOUR };

/**
 * Gap before a sweep that stopped on its batch limit runs again: long enough
 * for a rate limit to clear, short enough that a backlog drains the same day.
 */
export const SWEEP_RESUME_DELAY_MS = 5 * MS_PER_MINUTE;

export type BudgetName = keyof typeof BUDGETS;

/** A pool as the rate limiter takes it. */
/**
 * A pool's limit in force: the number above on the free plan, grown by the
 * same factor as the daily allowance on a paid one (convex/lib/emailAllowance.ts).
 */
export function windowFor(name: BudgetName): { limit: number; windowMs: number } {
  return { limit: scaled(BUDGETS[name].limit), windowMs: MS_PER_DAY };
}
export const CASE_ALERT_KEY = BUDGETS.caseAlert.key;

/**
 * Count `n` refusals against a pool for today (Eastern): people who got no
 * email at all. A full confirmation pool QUEUES the request
 * (convex/confirmationQueue.ts), so for confirmations this counts only what
 * the queue could not hold, or held past its limit. Alert pools still refuse.
 * Returns true when this is the first refusal of the day for the pool.
 */
export async function noteRefusal(ctx: MutationCtx, name: BudgetName, n = 1): Promise<boolean> {
  return bump(ctx, name, "count", n);
}

/**
 * Count `n` requests a full pool put in the queue today (Eastern). They are
 * not refusals: they go out as soon as the account has room. Returns true
 * when this is the first queued request of the day for the pool.
 */
export async function noteQueued(ctx: MutationCtx, name: BudgetName, n = 1): Promise<boolean> {
  return bump(ctx, name, "queued", n);
}

/**
 * Whether this is the day's first wait behind the site's own sign-up line, and if so, record it. A pool's notice is
 * once a day per pool (`noteQueued`); this cause is the whole site's, so its notice is once a day across every pool
 * (Nov 17 2026: a case confirmation at 1:18 PM and a bulletin one at 1:36 PM sent the same email twice).
 */
export async function claimSiteNotice(ctx: MutationCtx, name: BudgetName): Promise<boolean> {
  const day = easternDay(Date.now());
  const rows = await ctx.db
    .query("budgetRefusals")
    .withIndex("by_day_pool", (q) => q.eq("day", day))
    .collect();
  if (rows.some((r) => r.siteNoticeAt !== undefined)) return false;
  const mine = rows.find((r) => r.pool === name);
  if (mine) await ctx.db.patch(mine._id, { siteNoticeAt: Date.now() });
  else await ctx.db.insert("budgetRefusals", { day, pool: name, count: 0, siteNoticeAt: Date.now() });
  return true;
}

async function bump(ctx: MutationCtx, name: BudgetName, field: "count" | "queued", n: number): Promise<boolean> {
  if (n <= 0) return false;
  const day = easternDay(Date.now());
  const row = await ctx.db
    .query("budgetRefusals")
    .withIndex("by_day_pool", (q) => q.eq("day", day).eq("pool", name))
    .unique();
  if (!row) {
    await ctx.db.insert("budgetRefusals", { day, pool: name, count: field === "count" ? n : 0, ...(field === "queued" ? { queued: n } : {}) });
    return true;
  }
  const before = field === "count" ? row.count : (row.queued ?? 0);
  await ctx.db.patch(row._id, field === "count" ? { count: row.count + n } : { queued: before + n });
  return before === 0;
}
