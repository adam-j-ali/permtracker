import { easternHour, MS_PER_HOUR } from "@/lib/time";

/**
 * DOL's own notice on FLAG (a maintenance window, an outage), as stored by
 * scripts/ingest_flag_notice.py in perm_docs['flag_notice'] every 15 minutes.
 *
 * A notice shows only while its reading is current: a job that stops must not
 * keep a maintenance banner up for days, so a reading older than MAX_AGE_MS
 * reads as no notice.
 */
export interface FlagNotice {
  heading: string;
  body: string;
  /** When this notice was first seen on flag.dol.gov, epoch ms. */
  firstSeenAt: number;
  /** When flag.dol.gov was last read, epoch ms. */
  checkedAt: number;
}

export const FLAG_NOTICE_MAX_AGE_MS = 2 * 60 * 60 * 1000;

/** The notice to show now, or null: none up, an unreadable document, or a reading too old to trust. */
export function liveFlagNotice(doc: unknown, nowMs: number): FlagNotice | null {
  if (!doc || typeof doc !== "object") return null;
  const d = doc as Record<string, unknown>;
  if (d.active !== true) return null;
  const checkedAt = Number(d.checkedAt);
  const firstSeenAt = Number(d.firstSeenAt);
  if (!Number.isFinite(checkedAt) || nowMs - checkedAt > FLAG_NOTICE_MAX_AGE_MS) return null;
  const heading = typeof d.heading === "string" ? d.heading.trim() : "";
  const body = typeof d.body === "string" ? d.body.trim() : "";
  if (!heading && !body) return null;
  // A maintenance window DOL dates in the notice is over once its end has passed, though FLAG keeps the notice up
  // (the Dec 20 2026 Login.gov window still showed on Dec 21).
  const ends = noticeWindowEnd(`${heading} ${body}`);
  if (ends !== null && nowMs > ends) return null;
  return { heading, body, checkedAt, firstSeenAt: Number.isFinite(firstSeenAt) ? firstSeenAt : checkedAt };
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/**
 * When a dated window in DOL's notice ends, epoch ms, or null when the notice names none: "On Sunday, December 20, 2026,
 * between 12:00 AM and 2:00 AM Eastern Time" ends at 2:00 AM Eastern that day, on whichever Eastern
 * offset that hour is; an hour the spring change skips is the moment the clocks go forward.
 */
export function noticeWindowEnd(text: string): number | null {
  const date = /\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),\s*(\d{4})/i.exec(text);
  if (!date) return null;
  const after = text.slice(date.index);
  const window = /\band\s+(\d\d?):?(\d\d)?\s*(AM|PM|a\.m\.|p\.m\.)/i.exec(after);
  if (!window) return null;
  const month = MONTHS.indexOf(date[1]!.toLowerCase());
  let hour = Number(window[1]) % 12;
  if (/^p/i.test(window[3]!)) hour += 12;
  const minute = Number(window[2] ?? 0);
  const year = Number(date[3]);
  const daylight = Date.UTC(year, month, Number(date[2]), hour + 4, minute);
  return easternHour(daylight) === hour ? daylight : daylight + MS_PER_HOUR;
}
