/**
 * Every case a person keeps, on one picture made to be passed around a chat: a line per form with where it stands and
 * how long it's been (src/lib/myCase/caseCards.ts), in the share pictures' frame, so the site's name is always on it.
 *
 * NEVER A NAME, A NUMBER OR AN EMPLOYER. Every word is ours (the form, what people call it, the status) or USCIS's own
 * status title. A test feeds a case holding all three and reads every word the picture draws.
 */
import { longDate, shortDate } from "@convex/lib/months";

import { daysBetween } from "@/lib/time";
import { asciiOnly, textWidth } from "@/lib/pictureFontMetrics";
import { CHART_FILLS, CONTENT, FIGURE_FOOT, PICTURE_COLORS, SQUARE, framePicture, pen, wrapWords, type PictureLayout } from "@/lib/pictureFrame";

import { WHOSE_WORDS, type CaseCard, type CaseCardTone } from "./caseCards";

const C = PICTURE_COLORS;
/** The most lines a picture holds and stays readable in a chat; the rest are counted in one line. */
export const PICTURE_ROWS = 8;

const FILL: Readonly<Record<CaseCardTone, string>> = {
  good: CHART_FILLS.green!,
  waiting: CHART_FILLS.yellow!,
  bad: CHART_FILLS.red!,
  ended: CHART_FILLS.purple!,
};

export interface CasesPictureChoices {
  /** Filing and decision days, or only the days counted between them. */
  dates: boolean;
}

/** "132 days" or "1 day". */
const daysWords = (n: number): string => `${n.toLocaleString("en-US")} ${n === 1 ? "day" : "days"}`;

/** The line under a case's status: how long it took, or how long it's been. Empty when no filing day is saved. */
export function caseTimeWords(c: CaseCard, { dates }: CasesPictureChoices): string {
  const filed = dates && c.filed ? `Filed ${shortDate(c.filed)}` : "";
  if (c.tone === "waiting") return c.days === null ? "" : filed ? `${filed}, ${daysWords(c.days)}` : `${daysWords(c.days)} so far`;
  if (!c.decided) return filed;
  const after = c.days === null ? "" : `after ${daysWords(c.days)}`;
  if (dates) return [shortDate(c.decided), after].filter(Boolean).join(", ");
  return after && `A${after.slice(1)}`;
}

/** The account's newest coded update: "FTA1 on Dec 3, 2026", or how long ago with exact dates off. */
export function caseUpdateWords(c: CaseCard, today: string, { dates }: CasesPictureChoices): string {
  if (!c.update) return "";
  const ago = Math.max(0, daysBetween(c.update.on, today));
  return dates ? `${c.update.code} on ${shortDate(c.update.on)}` : `${c.update.code}, ${ago === 0 ? "today" : `${daysWords(ago)} ago`}`;
}

const formWords = (c: CaseCard): string => asciiOnly(`${WHOSE_WORDS[c.whose]}${c.form}`);

/** The picture. `today` is the reader's day, printed so an old picture says how old it is. */
export function layoutCasesPicture(cards: readonly CaseCard[], today: string, choices: CasesPictureChoices): PictureLayout {
  const p = pen();
  const x0 = CONTENT.x;
  const x1 = CONTENT.x + CONTENT.width;
  const shown = cards.slice(0, PICTURE_ROWS);
  let y = p.title(CONTENT.top, shown.length === 1 ? "My case" : "My cases", 92, 72);
  p.text(x1, y, asciiOnly(longDate(today) ?? today), "body", 30, C.muted, "right");
  y += 44;
  // Few cases are drawn larger, so the picture reads across a chat whatever it holds.
  const k = shown.length <= 2 ? 1.5 : shown.length <= 4 ? 1.25 : 1;
  const at = (n: number) => Math.round(n * k);
  const bar = at(28);
  const pad = at(24);
  const inner = CONTENT.width - bar - 2 * pad - at(20);
  const right = Math.round(inner * 0.52);
  const left = inner - right;
  for (const c of shown) {
    const status = wrapWords("bold", at(32), asciiOnly(c.status), right).slice(0, 3);
    const under = [caseTimeWords(c, choices), caseUpdateWords(c, today, choices)]
      .filter(Boolean)
      .flatMap((l) => wrapWords("body", at(28), asciiOnly(l), right));
    const name = wrapWords("body", at(30), asciiOnly(c.name), left);
    const h = Math.max(at(20) + status.length * at(40) + under.length * at(36), at(66) + name.length * at(38)) + at(22);
    p.rect(x0, y, CONTENT.width, h, C.paper, C.ink, 4);
    p.rect(x0, y, bar, h, FILL[c.tone], C.ink, 4);
    let size = at(52);
    while (size > 32 && textWidth("heading", size, formWords(c)) > left) size -= 2;
    p.text(x0 + bar + pad, y + at(62), formWords(c), "heading", size, C.ink);
    name.forEach((l, i) => p.text(x0 + bar + pad, y + at(102) + i * at(38), l, "body", at(30), C.soft));
    status.forEach((l, i) => p.text(x1 - pad, y + at(52) + i * at(40), l, "bold", at(32), C.ink, "right"));
    under.forEach((l, i) => p.text(x1 - pad, y + at(52) + status.length * at(40) + i * at(36), l, "body", at(28), C.soft, "right"));
    y += h + 20;
  }
  const rest = cards.length - shown.length;
  let last = y - 20;
  if (rest > 0) {
    last = y + 26;
    p.text(x0, last, `and ${rest} more`, "body", 30, C.soft);
  }
  return framePicture(p.ops, last, FIGURE_FOOT, SQUARE);
}

/** The same cases as words, for a post or a reply. */
export function casesWords(cards: readonly CaseCard[], today: string, choices: CasesPictureChoices): string {
  const line = (c: CaseCard): string => {
    const more = [caseTimeWords(c, choices), caseUpdateWords(c, today, choices)].filter(Boolean).map((l) => `. ${l}`);
    return `${WHOSE_WORDS[c.whose]}${c.form} (${c.name}): ${c.status}${more.join("")}`;
  };
  return [`${cards.length === 1 ? "My case" : "My cases"}, ${longDate(today) ?? today}`, "", ...cards.map(line), "", "Tracked free at https://permtracker.app"].join("\n");
}
