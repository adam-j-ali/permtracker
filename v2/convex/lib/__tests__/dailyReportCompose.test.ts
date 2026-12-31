import { describe, expect, it } from "vitest";

import type { PassRow } from "../newsPasses";
import {
  type DailyReport,
  type Facts,
  RESEND_SEND_ONLY,
  convexSections,
  readReport,
  reportSubject,
  reportText,
  worstStatus,
} from "../dailyReportCompose";

const NOW = Date.UTC(2026, 8, 28, 11, 30);

const facts = (over: Partial<Facts> = {}): Facts => ({
  users: 195,
  signups24h: 2,
  logins24h: 9,
  subs: [
    { kind: "case", live: 80, confirmed24h: 1, left24h: 0 },
    { kind: "news", live: 11, confirmed24h: 0, left24h: 1 },
  ],
  errors: { count: 0, top: [] },
  outbox: { sent24h: 3, failed24h: 0, queued: 0, oldestQueuedAt: null },
  refusals: [],
  ...over,
});

const report = (statuses: DailyReport["sections"][number]["status"][]): DailyReport => ({
  day: "2026-09-28",
  generatedAt: NOW,
  sections: statuses.map((status, i) => ({ key: `s${i}`, title: `S${i}`, status, summary: "x", lines: [] })),
});

describe("the verdict", () => {
  it("is the worst section, and 'off' (no credential yet) never alarms", () => {
    expect(worstStatus(["ok", "off", "ok"])).toBe("off");
    expect(worstStatus(["ok", "warn", "unknown"])).toBe("warn");
    expect(worstStatus(["warn", "fail"])).toBe("fail");
    expect(worstStatus([])).toBe("ok");
    expect(reportSubject(report(["ok", "off"]))).toBe("PERM Tracker daily, Mon Sep 28");
  });

  it("puts the count needing a look in the subject, failures first", () => {
    expect(reportSubject(report(["warn", "ok"]))).toMatch(/: 1 to watch$/);
    expect(reportSubject(report(["fail", "warn", "fail"]))).toMatch(/: 2 failing, 1 to watch$/);
  });

  it("lists the worst sections first in the text part", () => {
    const text = reportText(report(["ok", "fail"]));
    expect(text.indexOf("[FAIL]")).toBeLessThan(text.indexOf("[OK]"));
  });
});

describe("reading the workflow's JSON", () => {
  it("refuses a report with no valid day and cleans unknown statuses", () => {
    expect(readReport(null)).toBeNull();
    expect(readReport({ day: "yesterday", sections: [] })).toBeNull();
    const r = readReport({ day: "2026-09-28", sections: [{ key: "a", status: "bogus", lines: [1, "b"] }, 7] });
    expect(r?.sections).toHaveLength(1);
    expect(r?.sections[0]).toMatchObject({ status: "unknown", lines: ["1", "b"] });
  });
});

describe("the Convex sections", () => {
  it("warns when a week has Google sign-ups and no password sign-up (Nov 8 to 30 2026), and names the week otherwise", () => {
    const [broken] = convexSections({ ...facts(), signupMethods: { days: 7, password: 0, google: 21 } }, { sent: 40, bounced: 0, complained: 0 }, NOW);
    expect(broken!.status).toBe("warn");
    expect(broken!.summary).toMatch(/^Sign-ups, 7 days: 21 with Google and none with a password; /);
    const [fine] = convexSections({ ...facts(), signupMethods: { days: 7, password: 3, google: 18 } }, { sent: 40, bounced: 0, complained: 0 }, NOW);
    expect(fine!.status).toBe("ok");
    expect(fine!.lines).toContain("Sign-ups, 7 days: 18 with Google, 3 with a password");
  });

  it("are all ok on a quiet day, with counts and no addresses", () => {
    const [app, email, errors] = convexSections(facts(), { sent: 40, bounced: 0, complained: 0 }, NOW);
    expect([app!.status, email!.status, errors!.status]).toEqual(["ok", "ok", "ok"]);
    expect(app!.lines.join(" ")).toContain("case 80 (+1)");
    expect(app!.lines.join(" ")).toContain("news 11 (-1)");
    expect(JSON.stringify([app, email, errors])).not.toMatch(/@/);
  });

  it("prints how the week's password resets ended, and stays ok while they complete", () => {
    const [app] = convexSections(
      { ...facts(), resets: { days: 7, sent: 9, completed: 6, failed: 2 } },
      { sent: 40, bounced: 0, complained: 0 },
      NOW,
    );
    expect(app!.status).toBe("ok");
    expect(app!.lines).toContain("Password resets, 7 days: 9 codes sent, 6 completed, 2 wrong or expired codes");
    // A report from before the counts existed has no such line and no warning.
    const [older] = convexSections(facts(), { sent: 40, bounced: 0, complained: 0 }, NOW);
    expect(older!.lines.join(" ")).not.toContain("Password resets");
  });

  it("warns, in the section's own summary, when codes go out and no reset completes", () => {
    const [app] = convexSections(
      { ...facts(), resets: { days: 7, sent: 7, completed: 0, failed: 4 } },
      { sent: 40, bounced: 0, complained: 0 },
      NOW,
    );
    expect(app!.status).toBe("warn");
    expect(app!.summary).toMatch(/^No password reset has completed in 7 days \(7 codes sent\); /);
    expect(app!.lines).toContain(
      "Password resets, 7 days: 7 codes sent and none completed, 4 wrong or expired codes. Try one from the sign-in page.",
    );
  });

  it("watches a Resend day near the cap, a spam complaint, failed alerts and a refused budget", () => {
    const [, email] = convexSections(
      facts({
        outbox: { sent24h: 1, failed24h: 2, queued: 0, oldestQueuedAt: null },
        refusals: [
          { day: "2026-09-28", pool: "caseAlert", count: 3 },
          { day: "2026-09-28", pool: "authMail", count: 1 },
        ],
      }),
      { sent: 85, bounced: 1, complained: 1 },
      NOW,
    );
    expect(email!.status).toBe("warn");
    expect(email!.lines.join("\n")).toMatch(/85 of the 100/);
    // An alert a spent pool held back is still owed and goes on a later run; a code it held back never goes.
    expect(email!.lines.join("\n")).toMatch(/caseAlert was spent on 2026-09-28; 3 alerts waited for a later run/);
    expect(email!.lines.join("\n")).toMatch(/authMail turned away 1 on 2026-09-28 \(they got no email\)/);
    // A budget that turned somebody away did its job: a line, never the colour.
    const [, budget] = convexSections(facts({ refusals: [{ day: "2026-09-28", pool: "authMail", count: 1 }] }), { sent: 3, bounced: 0, complained: 0 }, NOW);
    expect(budget!.status).toBe("ok");
  });

  it("reports a queued day as information, and a queue left waiting half a day as a warning", () => {
    const [, calm] = convexSections(
      facts({ refusals: [{ day: "2026-09-28", pool: "caseConfirm", count: 0, queued: 15 }] }),
      { sent: 57, bounced: 0, complained: 0 },
      NOW,
    );
    expect(calm!.status).toBe("ok");
    expect(calm!.lines.join("\n")).toMatch(/caseConfirm was full on 2026-09-28; 15 waited in the queue/);
    expect(calm!.lines.join("\n")).not.toMatch(/turned away/);

    const [, stale] = convexSections(
      facts({ confirmationQueue: { waiting: 4, oldestQueuedAt: NOW - 13 * 60 * 60 * 1000 } }),
      { sent: 57, bounced: 0, complained: 0 },
      NOW,
    );
    expect(stale!.status).toBe("warn");
    expect(stale!.lines.join("\n")).toMatch(/4 confirmations waiting in the queue, the oldest for over 12 hours/);
  });

  it("reports yesterday's failed sends, warns on any given up, and on retries waiting a day", () => {
    const [, email] = convexSections(
      facts({ retries: { waiting: 3, oldestQueuedAt: NOW - 25 * 60 * 60 * 1000, retriedYesterday: 4, lostYesterday: 1 } }),
      { sent: 40, bounced: 0, complained: 0 },
      NOW,
    );
    const text = email!.lines.join("\n");
    expect(text).toMatch(/4 emails failed to send yesterday and went to the retry queue/);
    expect(text).toMatch(/1 email was given up on yesterday/);
    expect(text).toMatch(/3 failed emails waiting to retry, the oldest for over a day/);
    expect(email!.status).toBe("warn");
  });

  it("says when Resend could not be read instead of reporting zero sends, and why", () => {
    const [, email] = convexSections(facts(), "HTTP 500", NOW);
    expect(email!.status).toBe("unknown");
    expect(email!.lines[0]).toMatch(/could not be read: HTTP 500/);
    // A send-only key is a setting, not a fault: it must not read as an alarm every morning.
    const [, sendOnly] = convexSections(facts(), RESEND_SEND_ONLY, NOW);
    expect(sendOnly!.status).toBe("ok");
    expect(sendOnly!.lines[0]).toMatch(/can only send/);
  });

  it("flags an alert that has waited over a day, and many recorded errors as failing", () => {
    const [, email, errors] = convexSections(
      facts({
        outbox: { sent24h: 0, failed24h: 0, queued: 1, oldestQueuedAt: NOW - 2 * 86_400_000 },
        errors: { count: 25, top: [["caseStatusDirect.sweep", 25]] },
      }),
      { sent: 1, bounced: 0, complained: 0 },
      NOW,
    );
    expect(email!.status).toBe("warn");
    expect(errors!.status).toBe("fail");
    expect(errors!.lines).toEqual(["caseStatusDirect.sweep: 25"]);
  });

  it("names a single database miss the outside watch saw, without raising the section", () => {
    // Arrange: one 15-minute check found the database silent, and the next answered (convex/lib/serverWatch.ts)
    const f = facts({ serverBlips: [NOW - 3_600_000] });
    // Act
    const [, , errors] = convexSections(f, { sent: 1, bounced: 0, complained: 0 }, NOW);
    // Assert
    expect(errors!.status).toBe("ok");
    expect(errors!.lines.join(" ")).toMatch(
      /^The server's database didn't answer the outside watch's check once \(\d{1,2}:\d{2} [AP]M ET, \w{3} \d{1,2}\); the next check answered, so nothing was emailed\.$/,
    );
  });

  it("names database timeouts the routing list keeps on the admin page, without raising the section", () => {
    // Arrange: two timeouts that each came alone (errors.blip), nothing else
    const f = facts({ errors: { count: 0, top: [], quiet: 2 } });
    // Act
    const [, , errors] = convexSections(f, { sent: 1, bounced: 0, complained: 0 }, NOW);
    // Assert
    expect(errors!.status).toBe("ok");
    expect(errors!.lines).toEqual([
      "2 database timeouts or busy answers that didn't come again within the hour, so nothing was emailed.",
    ]);
  });
});

describe("law firms waiting for review", () => {
  it("adds no section when nothing waits", () => {
    expect(convexSections(facts(), { sent: 1, bounced: 0, complained: 0 }, NOW).map((s) => s.key)).not.toContain("firms");
    const quiet = convexSections(facts({ firmReview: { waiting: [] } }), { sent: 1, bounced: 0, complained: 0 }, NOW);
    expect(quiet.map((s) => s.key)).not.toContain("firms");
  });

  it("lists each firm with what waits and for how long, and asks for a look", () => {
    const sections = convexSections(
      facts({
        firmReview: {
          waiting: [
            { firmName: "Smith Immigration PLLC", kind: "edit", since: NOW - 5 * 3_600_000 },
            { firmName: "Doe Law Group", kind: "claim", since: NOW - 50 * 3_600_000 },
          ],
        },
      }),
      { sent: 1, bounced: 0, complained: 0 },
      NOW,
    );
    const firms = sections.find((s) => s.key === "firms")!;
    expect(firms.status).toBe("ok");
    expect(firms.summary).toBe("1 claim and 1 profile change waiting, the oldest for 2 days");
    expect(firms.lines).toContain("Doe Law Group: a claim to check by hand, waiting 2 days");
    expect(firms.lines).toContain("Smith Immigration PLLC: profile changes, waiting 5 hours");
    expect(firms.lines[firms.lines.length - 1]).toMatch(/\/admin#firm-claims$/);
  });
});

describe("timelines waiting for the owner", () => {
  it("adds no section when nothing waits", () => {
    const keys = convexSections(facts({ timelineQueue: { waiting: [] } }), { sent: 1, bounced: 0, complained: 0 }, NOW).map((s) => s.key);
    expect(keys).not.toContain("timelines");
  });

  it("counts the new ones and the changed ones apart, with the oldest wait and the place to act", () => {
    const day = 24 * 60 * 60 * 1000;
    const f = facts({
      timelineQueue: {
        waiting: [
          { edited: false, since: NOW - 2 * day },
          { edited: false, since: NOW - 60 * 60 * 1000 },
          { edited: true, since: NOW - 3 * 60 * 60 * 1000 },
        ],
      },
    });
    const section = convexSections(f, { sent: 1, bounced: 0, complained: 0 }, NOW).find((s) => s.key === "timelines")!;
    expect(section.status).toBe("ok");
    expect(section.summary).toBe("2 new and 1 changed after you approved it, the oldest for 2 days");
    expect(section.lines).toEqual(["Approve or decline them at https://permtracker.app/admin#timelines"]);
  });
});

describe("reviews waiting for the owner", () => {
  it("adds no section when nothing waits", () => {
    const keys = convexSections(facts({ reviewQueue: { waiting: [] } }), { sent: 1, bounced: 0, complained: 0 }, NOW).map((s) => s.key);
    expect(keys).not.toContain("reviews");
  });

  it("lists each one by where it came from, its stars and its wait, never a name, and asks for a look", () => {
    // Arrange
    const day = 24 * 60 * 60 * 1000;
    const f = facts({
      reviewQueue: {
        waiting: [
          { source: "alert", rating: 5, since: NOW - 3 * day },
          { source: "site", rating: 2, since: NOW - 2 * 60 * 60 * 1000 },
        ],
      },
    });
    // Act
    const reviews = convexSections(f, { sent: 1, bounced: 0, complained: 0 }, NOW).find((s) => s.key === "reviews")!;
    // Assert
    expect(reviews.status).toBe("ok");
    expect(reviews.summary).toBe("2 waiting, the oldest for 3 days");
    expect(reviews.lines).toEqual([
      "A rating tapped in an alert email (stars only), 5 of 5, waiting 3 days",
      "A written review, 2 of 5, waiting 2 hours",
      "Approve or decline them at https://permtracker.app/admin#reviews",
    ]);
  });
});

describe("the accounts line", () => {
  it("splits accounts and sign-ups by who they're for, when the counts exist", () => {
    const app = convexSections(
      facts({
        audiences: { practice: 40, "own-case": 120, other: 20, unstated: 15 },
        signupsByAudience: { practice: 1, "own-case": 1, other: 0, unstated: 0 },
      }),
      RESEND_SEND_ONLY,
      NOW,
    ).find((s) => s.key === "app")!;
    expect(app.summary).toBe("2 sign-ups (1 in practice, 1 own case), 9 signed in (24 h)");
    expect(app.lines[0]).toBe("195 accounts in all: 40 in practice, 120 own case, 20 other, 15 no role");
  });

  it("reads a stored report from before the split exactly as it read then", () => {
    const app = convexSections(facts(), RESEND_SEND_ONLY, NOW).find((s) => s.key === "app")!;
    expect(app.summary).toBe("2 sign-ups, 9 signed in (24 h)");
    expect(app.lines[0]).toBe("195 accounts in all");
  });
});

describe("alert ratings", () => {
  it("adds a section with the scores and the newest notes once anyone has rated", () => {
    const sections = convexSections(
      facts({ ratings: { count: 3, average: 4.333, byScore: [0, 0, 0, 2, 1], notes: [{ score: 5, note: "Clear and fast", updatedAt: NOW }] } }),
      RESEND_SEND_ONLY,
      NOW,
    );
    const section = sections.find((s) => s.key === "ratings")!;
    expect(section.status).toBe("ok");
    expect(section.summary).toBe("3 ratings, average 4.3 of 5");
    expect(section.lines).toEqual(["Scores 1 to 5: 0, 0, 0, 2, 1", "5 of 5: Clear and fast"]);
    // Errors keeps its third place whatever sections follow.
    expect(sections[2]!.key).toBe("errors");
  });

  it("stays out of the report until someone rates", () => {
    const keys = convexSections(facts({ ratings: { count: 0, average: null, byScore: [0, 0, 0, 0, 0], notes: [] } }), RESEND_SEND_ONLY, NOW).map((s) => s.key);
    expect(keys).not.toContain("ratings");
    expect(convexSections(facts(), RESEND_SEND_ONLY, NOW).map((s) => s.key)).not.toContain("ratings");
  });
});

describe("API keys and webhooks", () => {
  const developers = (over: Partial<NonNullable<Facts["developers"]>["webhooks"]> = {}): NonNullable<Facts["developers"]> => ({
    keys: { live: 4, sandbox: 1, byScope: { read: 5, export: 3, live_lookup: 2, webhooks: 2, cases_read: 0 } },
    webhooks: { endpoints: 3, paused: 0, pending: 0, held: 0, deliveredSince: 40, failedSince: 0, watches: 12, ...over },
  });

  it("stays out of the report until someone has a key or an endpoint", () => {
    const none = { keys: { live: 0, sandbox: 0, byScope: { read: 0, export: 0, live_lookup: 0, webhooks: 0, cases_read: 0 } },
      webhooks: { endpoints: 0, paused: 0, pending: 0, held: 0, deliveredSince: 0, failedSince: 0, watches: 0 } };
    expect(convexSections(facts({ developers: none }), RESEND_SEND_ONLY, NOW).map((s) => s.key)).not.toContain("developers");
    expect(convexSections(facts(), RESEND_SEND_ONLY, NOW).map((s) => s.key)).not.toContain("developers");
  });

  it("lists working keys by scope and the day's deliveries, ok when nothing failed", () => {
    const sections = convexSections(facts({ developers: developers() }), RESEND_SEND_ONLY, NOW);
    const s = sections.find((x) => x.key === "developers")!;
    expect(s.status).toBe("ok");
    expect(s.summary).toBe("4 live keys, 3 webhook endpoints, 40 deliveries in 24 h");
    expect(s.lines).toEqual([
      "Keys by scope: read 5, export 3, live_lookup 2, webhooks 2 (1 sandbox key besides)",
      "Webhooks: 12 watches, 0 failed in 24 h, 0 waiting",
    ]);
    expect(sections[2]!.key).toBe("errors");
  });

  it("keeps one endpoint's failures as lines, and asks for a look only when nothing gets through", () => {
    const section = (over: Parameters<typeof developers>[0]) =>
      convexSections(facts({ developers: developers(over) }), RESEND_SEND_ONLY, NOW).find((x) => x.key === "developers")!;
    const one = section({ paused: 1, held: 7, failedSince: 2, pending: 3 });
    expect(one.status).toBe("ok");
    expect(one.lines).toContain("Webhooks: 12 watches, 2 failed in 24 h, 3 waiting");
    expect(one.lines).toContain("1 endpoint paused after a day of failures, holding 7 deliveries");
    expect(section({ failedSince: 9, deliveredSince: 0 }).status).toBe("warn");
  });
});

describe("browser notifications and Telegram", () => {
  it("stays out of the report until either has counted anything", () => {
    expect(convexSections(facts(), RESEND_SEND_ONLY, NOW).map((x) => x.key)).not.toContain("channels");
    expect(convexSections(facts({ channels: [] }), RESEND_SEND_ONLY, NOW).map((x) => x.key)).not.toContain("channels");
  });

  it("counts each channel's sends since yesterday, ok when nothing failed or stopped", () => {
    const s = convexSections(
      facts({
        channels: [
          { day: "2026-09-27", channel: "push", sent: 30, failed: 0, closed: 2, held: 0 },
          { day: "2026-09-28", channel: "push", sent: 4, failed: 0, closed: 0, held: 0 },
          { day: "2026-09-28", channel: "telegram", sent: 7, failed: 0, closed: 1, held: 0 },
        ],
      }),
      RESEND_SEND_ONLY,
      NOW,
    ).find((x) => x.key === "channels")!;
    expect(s.status).toBe("ok");
    expect(s.summary).toBe("41 sent since yesterday");
    expect(s.lines).toEqual([
      "Browser notifications: 34 sent, 0 failed, 2 closed by the browser",
      "Telegram: 7 sent, 0 failed, 1 chat that blocked the bot or was gone",
    ]);
  });

  it("asks for a look at a failed send; a run that stopped with messages owed is a line", () => {
    const section = (failed: number) =>
      convexSections(
        facts({
          channels: [
            { day: "2026-09-28", channel: "push", sent: 1, failed, closed: 0, held: 0 },
            { day: "2026-09-28", channel: "telegram", sent: 0, failed: 0, closed: 0, held: 3 },
          ],
        }),
        RESEND_SEND_ONLY,
        NOW,
      ).find((x) => x.key === "channels")!;
    expect(section(0).status).toBe("ok");
    const s = section(2);
    expect(s.status).toBe("warn");
    expect(s.lines).toContain("Browser notifications: 1 sent, 2 failed, 0 closed by the browser");
    expect(s.lines).toContain(
      "Telegram: 3 runs stopped with messages still owed (the day's messages spent, Telegram's flood limit or a run's cap); they go at the next check",
    );
  });
});

describe("the server's alert feeds", () => {
  const HOUR = 3_600_000;

  it("stays out of the report until either feed has posted", () => {
    expect(convexSections(facts(), RESEND_SEND_ONLY, NOW).map((x) => x.key)).not.toContain("feeds");
    expect(
      convexSections(facts({ feeds: { blockDayAt: null, receiptResultsAt: null, receiptsWatched: 0 } }), RESEND_SEND_ONLY, NOW).map((x) => x.key),
    ).not.toContain("feeds");
  });

  it("names when each feed last posted, in Eastern time, and stays ok while both are fresh", () => {
    const s = convexSections(
      facts({ feeds: { blockDayAt: NOW - 20 * HOUR, receiptResultsAt: NOW - 3 * HOUR, receiptsWatched: 40 } }),
      RESEND_SEND_ONLY,
      NOW,
    ).find((x) => x.key === "feeds")!;
    expect(s.status).toBe("ok");
    expect(s.lines).toEqual([
      "Receipt block counts last posted 11:30 AM ET, Sep 27",
      "The USCIS receipt checker last posted 4:30 AM ET, Sep 28, for 40 watched receipts",
    ]);
  });

  it("asks for a look when the block counts are a day and a half old, or the checker is quiet 12 hours with receipts watched", () => {
    const stale = convexSections(
      facts({ feeds: { blockDayAt: NOW - 40 * HOUR, receiptResultsAt: NOW - 13 * HOUR, receiptsWatched: 40 } }),
      RESEND_SEND_ONLY,
      NOW,
    ).find((x) => x.key === "feeds")!;
    expect(stale.status).toBe("warn");
    expect(stale.summary).toBe("block counts 40 h old; the receipt checker quiet 13 h");
    const idle = convexSections(
      facts({ feeds: { blockDayAt: NOW - 2 * HOUR, receiptResultsAt: NOW - 13 * HOUR, receiptsWatched: 0 } }),
      RESEND_SEND_ONLY,
      NOW,
    ).find((x) => x.key === "feeds")!;
    expect(idle.status, "nothing watched, nothing to check").toBe("ok");
  });

  it("says how long receipt alerts took after the checker read a change", () => {
    const lines = (receiptLag: { alerts: number; medianMs: number; longestMs: number } | null) =>
      convexSections(
        facts({ feeds: { blockDayAt: null, receiptResultsAt: NOW - HOUR, receiptsWatched: 5, receiptLag } }),
        RESEND_SEND_ONLY,
        NOW,
      ).find((x) => x.key === "feeds")!.lines;
    expect(lines({ alerts: 12, medianMs: 90_000, longestMs: 3 * HOUR })[1]).toBe(
      "Receipt alerts this week went out a median of 2 minutes after we read the change, 180 minutes at the longest (12 alerts)",
    );
    expect(lines(null)).toHaveLength(1);
  });

  it("says how long a change could have waited for us, and warns once the checks are too far apart for the site's words", () => {
    const at = (medianMinutes: number) =>
      convexSections(
        facts({ feeds: { blockDayAt: null, receiptResultsAt: NOW - HOUR, receiptsWatched: 5, receiptGap: { changes: 9, medianMinutes, longestMinutes: 168 } } }),
        RESEND_SEND_ONLY,
        NOW,
      ).find((x) => x.key === "feeds")!;
    expect(at(58).status).toBe("ok");
    expect(at(58).lines[1]).toBe(
      "Receipt changes this week were seen a median of 58 minutes after the check before, 168 minutes at the longest: the most each could have waited for us (9 changes)",
    );
    expect(at(100).summary).toBe("receipts checked 100 minutes apart, where the site says every hour");
  });

  it("asks for a look once more than 1,500 receipts are watched, before the cap refuses anyone", () => {
    const at = (receiptsWatched: number) =>
      convexSections(facts({ feeds: { blockDayAt: NOW - HOUR, receiptResultsAt: NOW - HOUR, receiptsWatched } }), RESEND_SEND_ONLY, NOW).find(
        (x) => x.key === "feeds",
      )!;
    expect(at(1500).status).toBe("ok");
    expect(at(1501).status).toBe("warn");
    expect(at(1501).summary).toBe("1,501 receipts watched, of the 2,000 the site can hold: raise the cap before it fills");
  });

  it("fails, by name, when a block-news pass was asked for and never finished, or the counts stopped coming", () => {
    const at = (passes: PassRow[]) =>
      convexSections(facts({ feeds: { blockDayAt: NOW - HOUR, receiptResultsAt: null, receiptsWatched: 0, passes } }), RESEND_SEND_ONLY, NOW).find(
        (x) => x.key === "feeds",
      )!;
    const load: PassRow = { pass: "load", askedAt: NOW - 2 * HOUR, ranAt: NOW - 2 * HOUR };
    expect(at([load, { pass: "email", askedAt: NOW - 50 * HOUR, ranAt: NOW - 50 * HOUR }]).status, "asked and finished").toBe("ok");
    const dead = at([load, { pass: "telegram", askedAt: NOW - 3 * HOUR, ranAt: NOW - 30 * HOUR }]);
    expect(dead.status).toBe("fail");
    expect(dead.summary).toBe("block Telegram messages asked for 3 h ago and never finished");
    expect(at([{ ...load, askedAt: NOW - 40 * HOUR }]).summary).toBe("the server's block counts haven't arrived for 40 h");
  });
});
