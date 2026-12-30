import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { BUDGETS, LIST_MAIL_POOLS, PUSH_BUDGETS, TELEGRAM_BUDGETS } from "@convex/lib/alertBudgets";
import { ALERT_RESERVE, LIST_CEILING, PUBLIC_CEILING, RESEND_DAILY_CAP } from "@convex/lib/emailLimits";

/**
 * The budget table the senders enforce and the admin panel reports is held to
 * the arithmetic written out in convex/caseAlerts.ts, so the two cannot drift
 * apart again (they did once: the ledger read 10 a day for case confirmations
 * against a real 15). Since Sep 29 2026 the pools are per-kind bounds and the
 * day's real count guards Resend's 100 (convex/lib/emailLimits.ts).
 */
describe("the daily email budget table", () => {
  it("matches the ledger in convex/caseAlerts.ts, line by line", () => {
    // Every pool is either list mail or the sign-in codes; nothing is uncounted.
    expect(Object.keys(BUDGETS).sort()).toEqual([...LIST_MAIL_POOLS, "authMail"].sort());
    const ledger = readFileSync(join(process.cwd(), "convex/caseAlerts.ts"), "utf8");
    for (const [line, n] of [
      ["queue-alert confirmations", BUDGETS.queueConfirm.limit],
      ["case-alert confirmations", BUDGETS.caseConfirm.limit],
      ["case alerts", BUDGETS.caseAlert.limit],
      ["bulletin-alert confirmations", BUDGETS.bulletinConfirm.limit],
      ["bulletin alerts", BUDGETS.bulletinAlert.limit],
      ["preference-center links", BUDGETS.prefsLink.limit],
      ["digest confirmations", BUDGETS.digestConfirm.limit],
      ["firm-page claim emails", BUDGETS.firmClaim.limit],
      ["webhook pause notices", BUDGETS.webhookPause.limit],
      ["support mail forwards", BUDGETS.supportForward.limit],
      ["possible PERM matches", BUDGETS.pipelineMatch.limit],
      ["policy change notices", BUDGETS.policyNotice.limit],
      ["second-person reminder invitations", BUDGETS.reminderInvite.limit],
      ["second-person deadline reminders", BUDGETS.reminderCopy.limit],
      ["client case invitations", BUDGETS.clientInvite.limit],
      ["requests to clients", BUDGETS.clientAsk.limit],
      ["team invitations", BUDGETS.teamInvite.limit],
      ["USCIS receipt confirmations", BUDGETS.uscisConfirm.limit],
      ["USCIS receipt alerts", BUDGETS.uscisAlert.limit],
      ["day-7 emails", BUDGETS.daySeven.limit],
      ["check-in notes", BUDGETS.checkIn.limit],
      ["daily case updates", BUDGETS.caseDay.limit],
      ["premium processing reminders", BUDGETS.premiumReminder.limit],
      ["inquiry reminders", BUDGETS.inquiryReminder.limit],
      ["filing month confirmations", BUDGETS.monthConfirm.limit],
      ["filing month alerts", BUDGETS.monthAlert.limit],
      ["posted time confirmations", BUDGETS.postedConfirm.limit],
      ["posted time alerts", BUDGETS.postedAlert.limit],
      ["sign-in and reset codes", BUDGETS.authMail.limit],
    ] as const) {
      expect(ledger).toMatch(new RegExp(`${line}\\s+${n}/day`));
    }
    expect(ledger).toMatch(new RegExp(`list mail[\\s*]+stops at ${LIST_CEILING} of Resend's ${RESEND_DAILY_CAP}`));
    expect(ledger).toMatch(new RegExp(`stops at ${PUBLIC_CEILING} \\(PUBLIC_CEILING\\)`));
  });

  it("names the browser notifications' own bounds in the ledger, apart from the email pools", () => {
    const ledger = readFileSync(join(process.cwd(), "convex/caseAlerts.ts"), "utf8");
    expect(ledger).toMatch(new RegExp(`new receipt notifications\\s+${PUSH_BUDGETS.receiptSubscribe.limit} a day`));
    expect(ledger).toMatch(new RegExp(`new block notifications\\s+${PUSH_BUDGETS.blockSubscribe.limit} a day`));
    expect(ledger).toMatch(new RegExp(`new queue notifications\\s+${PUSH_BUDGETS.queueSubscribe.limit} a day`));
    expect(ledger).toMatch(new RegExp(`new employer notifications\\s+${PUSH_BUDGETS.employerSubscribe.limit} a day`));
    // A push spends no email, so no push bound may sit among the email pools.
    for (const b of Object.values(PUSH_BUDGETS)) expect(Object.values(BUDGETS).map((x) => x.key)).not.toContain(b.key);
  });

  it("names the Telegram messages' own bounds in the ledger, apart from the email pools", () => {
    const ledger = readFileSync(join(process.cwd(), "convex/caseAlerts.ts"), "utf8");
    expect(ledger).toMatch(new RegExp(`Telegram messages\\s+${TELEGRAM_BUDGETS.send.limit} a day`));
    expect(ledger).toMatch(new RegExp(`new Telegram links\\s+${TELEGRAM_BUDGETS.link.limit} a day`));
    expect(ledger).toMatch(new RegExp(`Telegram evening messages\\s+${TELEGRAM_BUDGETS.daily.limit} a day`));
    expect(ledger).toMatch(new RegExp(`Telegram figures on request\\s+${TELEGRAM_BUDGETS.dailyNow.limit} a day`));
    expect(ledger).toMatch(new RegExp(`Telegram lookups\\s+${TELEGRAM_BUDGETS.lookup.limit} a day`));
    // Each Telegram pool has its own key, so one never spends another's.
    expect(new Set(Object.values(TELEGRAM_BUDGETS).map((b) => b.key)).size).toBe(Object.keys(TELEGRAM_BUDGETS).length);
    // A message spends no email, so no Telegram bound may sit among the email pools.
    for (const b of Object.values(TELEGRAM_BUDGETS)) expect(Object.values(BUDGETS).map((x) => x.key)).not.toContain(b.key);
  });

  it("keeps room for alerts above everything a stranger can set off", () => {
    expect(PUBLIC_CEILING).toBe(LIST_CEILING - ALERT_RESERVE);
    // Owner's floor: 30 on Oct 10 2026, lowered to 15 on Oct 13 2026 (5:17 PM EDT) so sign-ups stop
    // waiting until 8 PM. A heavy decision day can now push some alerts to the next UTC day.
    expect(ALERT_RESERVE).toBeGreaterThanOrEqual(15);
  });

  it("keeps room for sign-in codes under Resend's daily cap", () => {
    expect(LIST_CEILING).toBeLessThan(RESEND_DAILY_CAP);
    expect(RESEND_DAILY_CAP - LIST_CEILING).toBeGreaterThanOrEqual(10);
  });

  it("never shrinks a pool below what Sep 28 2026 needed", () => {
    // 15 case confirmations went out in 20 hours and 15 more were refused.
    expect(BUDGETS.caseConfirm.limit).toBeGreaterThanOrEqual(30);
    expect(BUDGETS.authMail.limit).toBeGreaterThan(40);
  });
});
