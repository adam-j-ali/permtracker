/**
 * One list of alert topics (convex/lib/alertTopics.ts) that every channel's own list must agree with: a kind added to
 * email, Telegram or browser notifications without a topic here fails, and so does a topic naming a kind a channel
 * doesn't have.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { ALERT_KINDS } from "./alertKinds";
import { ALERT_TOPICS, topicsWithout } from "./alertTopics";
import { SUBSCRIBER_KINDS } from "./mailKinds";
import { TELEGRAM_KINDS } from "./telegramKinds";

const topics = Object.values(ALERT_TOPICS);
const sorted = (xs: readonly string[]) => [...xs].sort();

describe("alert topics", () => {
  it("name every email alert kind once", () => {
    expect(sorted(topics.map((t) => t.email))).toEqual(sorted(ALERT_KINDS));
  });

  it("name every Telegram kind once", () => {
    expect(sorted(topics.flatMap((t) => (t.telegram ? [t.telegram] : [])))).toEqual(sorted(TELEGRAM_KINDS));
  });

  it("name every browser-notification table once", () => {
    const schema = readFileSync(join(process.cwd(), "convex/schema.ts"), "utf8");
    const tables = [...schema.matchAll(/^ {2}(\w+PushAlerts): defineTable\(/gm)].map((m) => m[1]!);
    expect(tables.length).toBeGreaterThan(0);
    expect(sorted(topics.flatMap((t) => (t.push ? [t.push] : [])))).toEqual(sorted(tables));
  });

  it("only use email ids a preferences link can turn off, the pipeline match aside (it rides on the case alert)", () => {
    const off = new Set<string>(SUBSCRIBER_KINDS);
    expect(topics.map((t) => t.email).filter((k) => !off.has(k))).toEqual(["match"]);
  });

  it("say which topics each channel doesn't carry yet", () => {
    expect(topicsWithout("telegram")).toEqual(["queue", "employer", "match"]);
    expect(topicsWithout("push")).toEqual(["queue", "employer", "match"]);
  });
});
