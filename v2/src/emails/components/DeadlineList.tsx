/**
 * Dates that are coming or have passed, most urgent first, under a heading for each week: which case, what it is (the
 * row's own link), its day, and how far off it is in words. The edge's colour repeats the heading and is never the
 * only sign. The daily reminders, their copy to a second person and the weekly summary share it.
 */
import { Section, Text } from "react-email";

import { formatDateForDisplay, type DigestDeadline } from "../../../convex/lib/digestHelpers";
import { formatRelativeDays } from "../../../convex/lib/time";
import type { HeroTint } from "./EmailHero";
import { ItemList, Para, PartTitle } from "./EmailParts";
import { SANS_STACK } from "./fonts";
import { STATUS_BLOCK } from "./StatusRail";

type Urgency = DigestDeadline["urgency"];

export interface DeadlineListItem {
  deadlineType: string;
  deadlineDate: string;
  daysUntil: number;
  urgency: Urgency;
  /** Which case it's on, when the email holds more than one. */
  what?: string;
  href?: string;
  note?: string;
}

const GROUPS: readonly { key: Urgency; words: string }[] = [
  { key: "overdue", words: "Overdue" },
  { key: "urgent", words: "This week" },
  { key: "upcoming", words: "Next week" },
  { key: "later", words: "Coming up" },
];

const FILL: Record<Urgency, string> = {
  overdue: STATUS_BLOCK.bad.fill,
  urgent: STATUS_BLOCK.aside.fill,
  upcoming: STATUS_BLOCK.wait.fill,
  later: "#2563EB",
};

/** The hero's fill for the most urgent date in the email. */
export const URGENCY_TINT: Record<Urgency, HeroTint> = { overdue: "bad", urgent: "aside", upcoming: "wait", later: "blue" };

/** "January 2, 2027, in 7 days". */
export function dayWithDistance(d: Pick<DeadlineListItem, "deadlineDate" | "daysUntil">): string {
  return `${formatDateForDisplay(d.deadlineDate)}, ${distance(d.daysUntil)}`;
}

/** "in 7 days", "tomorrow", "2 days overdue", inside a sentence. */
export const distance = (daysUntil: number): string => formatRelativeDays(daysUntil).toLowerCase();

/** One heading's rows, each edged in its own urgency's colour; nothing without a row. */
export function DeadlineRows({ title, items }: { title: string; items: readonly DeadlineListItem[] }) {
  if (items.length === 0) return null;
  return (
    <Section>
      <PartTitle>{`${title} (${items.length})`}</PartTitle>
      <ItemList
        items={items.map((r) => ({ mark: FILL[r.urgency], over: r.what, title: r.deadlineType, href: r.href, body: dayWithDistance(r), note: r.note }))}
      />
    </Section>
  );
}

/** `label` words each heading, when the rows under it come after others ("Also this week"). */
export function DeadlineList({ items, label = (words) => words }: { items: readonly DeadlineListItem[]; label?: (words: string) => string }) {
  return (
    <>
      {GROUPS.map(({ key, words }) => (
        <DeadlineRows key={key} title={label(words)} items={items.filter((i) => i.urgency === key)} />
      ))}
    </>
  );
}

/** Under dates the person waiting on the case reads about but doesn't act on: who does, once however many rows say it. */
export function CloseLines({ items }: { items: readonly { close?: string }[] }) {
  return [...new Set(items.flatMap((i) => i.close ?? []))].map((line) => <Para key={line}>{line}</Para>);
}

/** One date on its own, large, with how far off it is where nothing above says so. */
export function BigDate({ deadlineDate, daysUntil }: { deadlineDate: string; daysUntil?: number }) {
  return (
    <Section style={styles.wrap}>
      <Text className="em-text" style={styles.day}>
        {formatDateForDisplay(deadlineDate)}
      </Text>
      {daysUntil === undefined ? null : (
        <Text className="em-text-body" style={styles.away}>
          {formatRelativeDays(daysUntil).replace(/^in/, "In")}
        </Text>
      )}
    </Section>
  );
}

const styles = {
  wrap: { margin: "0 0 16px 0" },
  day: { fontFamily: SANS_STACK, color: "#000001", fontSize: "24px", fontWeight: 700 as const, lineHeight: "30px", margin: 0 },
  away: { fontFamily: SANS_STACK, color: "#2A2A2A", fontSize: "16px", lineHeight: "24px", margin: "2px 0 0 0" },
} as const;
