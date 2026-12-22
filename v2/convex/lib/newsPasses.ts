/** The block-news passes (convex/newsPasses.ts) and when one is late. */
export type NewsPass = "load" | "email" | "daily" | "push" | "telegram";

export interface PassRow {
  pass: NewsPass;
  askedAt: number;
  ranAt: number | null;
}

/** A pass starts within seconds of its asking and works through its followers in minutes. */
const PASS_LATE_MS = 3_600_000;
/** The load comes every day; a day and a half without one is a load that stopped. */
const LOAD_LATE_MS = 36 * 3_600_000;

const NAMES: Record<NewsPass, string> = {
  load: "the server's block counts",
  email: "block emails",
  daily: "the daily blocks email",
  push: "block browser notifications",
  telegram: "block Telegram messages",
};

/** Each pass that hasn't run in its own expected time, in words. */
export function latePasses(rows: PassRow[], now: number): string[] {
  const hours = (ms: number) => `${Math.floor(ms / 3_600_000)} h`;
  return rows.flatMap((r) => {
    if (r.pass === "load") return now - r.askedAt > LOAD_LATE_MS ? [`${NAMES.load} haven't arrived for ${hours(now - r.askedAt)}`] : [];
    const waiting = r.ranAt === null || r.ranAt < r.askedAt;
    return waiting && now - r.askedAt > PASS_LATE_MS ? [`${NAMES[r.pass]} asked for ${hours(now - r.askedAt)} ago and never finished`] : [];
  });
}
