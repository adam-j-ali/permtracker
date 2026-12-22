/**
 * One list of alert topics (convex/lib/alertTopics.ts) that every channel's own list must agree with: a kind added to
 * email, Telegram or browser notifications without a topic here fails, and so does a topic naming a kind a channel
 * doesn't have.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { ALERT_KINDS } from "./alertKinds";
import { ALERT_TOPICS, RIDES_ON_CASE, topicsWithout, type AlertTopicId } from "./alertTopics";
import { SUBSCRIBER_KINDS } from "./mailKinds";
import { TELEGRAM_KINDS } from "./telegramKinds";

const topics = Object.values(ALERT_TOPICS);
/** The topics with a follow of their own on each channel: a topic riding on the case's names the case's table and kind. */
const own = (Object.keys(ALERT_TOPICS) as AlertTopicId[]).filter((t) => !RIDES_ON_CASE.includes(t)).map((t) => ALERT_TOPICS[t]);
const sorted = (xs: readonly string[]) => [...xs].sort();

describe("alert topics", () => {
  it("name every email alert kind once", () => {
    expect(sorted(topics.map((t) => t.email))).toEqual(sorted(ALERT_KINDS));
  });

  it("name every Telegram kind once", () => {
    expect(sorted(own.flatMap((t) => (t.telegram ? [t.telegram] : [])))).toEqual(sorted(TELEGRAM_KINDS));
  });

  it("name every browser-notification table once", () => {
    const schema = readFileSync(join(process.cwd(), "convex/schema.ts"), "utf8");
    const tables = [...schema.matchAll(/^ {2}(\w+PushAlerts): defineTable\(/gm)].map((m) => m[1]!);
    expect(tables.length).toBeGreaterThan(0);
    expect(sorted(own.flatMap((t) => (t.push ? [t.push] : [])))).toEqual(sorted(tables));
  });

  it("carry the pipeline match on the wage request's own case follow, on every channel", () => {
    expect(RIDES_ON_CASE).toEqual(["match"]);
    expect(ALERT_TOPICS.match.push).toBe(ALERT_TOPICS.case.push);
    expect(ALERT_TOPICS.match.telegram).toBe(ALERT_TOPICS.case.telegram);
  });

  it("only use email ids a preferences link can turn off, the pipeline match aside (it rides on the case alert)", () => {
    const off = new Set<string>(SUBSCRIBER_KINDS);
    expect(topics.map((t) => t.email).filter((k) => !off.has(k))).toEqual(["match"]);
  });

  it("say which topics each channel doesn't carry yet", () => {
    // A filing month follow is email only (convex/monthAlerts.ts): its one email answers it. A posted time follow is
    // email only too (convex/postedAlerts.ts).
    expect(topicsWithout("telegram")).toEqual(["month", "posted", "policy"]);
    expect(topicsWithout("push")).toEqual(["month", "posted", "policy"]);
  });
});
