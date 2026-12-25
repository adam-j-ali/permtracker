/**
 * A person's whole road as one picture: a bar for each form on one line of days, so forms filed together read side by
 * side, then every step by date with its day number. It's built from the same cards the one-form pictures draw
 * (src/lib/timelinePicture.ts), so it carries nothing they don't: never a receipt number and never a name.
 *
 * Day 0 is the first form's first day. A form still waiting runs to today with an open end.
 */
import { textWidth, wrapText } from "@/lib/pictureFontMetrics";
import { CONTENT, PICTURE_COLORS as C, framePicture, pen, type PictureLayout } from "@/lib/pictureFrame";
import { daysBetween } from "@/lib/time";
import { FOOT_LINE, NO_READING, type TimelineCard } from "@/lib/timelinePicture";
import { shortDate } from "@convex/lib/months";

/** The most rows the picture lists; the newest are kept and the rest counted in a line. */
export const MAX_STEPS = 40;

export interface TogetherBar {
  form: string;
  from: string;
  to: string;
  days: number;
  decided: boolean;
  /** Counted from the I-485's filing, because the form's own filing day isn't in the timeline. */
  withI485: boolean;
}

export interface TogetherStep {
  on: string;
  day: number;
  forms: string[];
  label: string;
  code: string | null;
  decision: boolean;
}

export interface Together {
  from: string;
  to: string;
  days: number;
  /** Every form on it is decided. */
  decided: boolean;
  bars: TogetherBar[];
  steps: TogetherStep[];
  /** Each office with the forms it holds, in the bars' order. */
  offices: { name: string; forms: string[] }[];
  source: TimelineCard["source"];
}

/** The cards as one road, or null when fewer than two of them have a first day: one form's own picture says it all. */
export function togetherOf(cards: readonly TimelineCard[]): Together | null {
  const dated = cards.filter((c) => c.start !== null && c.days !== null);
  if (dated.length < 2) return null;
  const from = dated.map((c) => c.start!.on).sort()[0]!;
  const to = dated.map((c) => c.end.on).sort().at(-1)!;
  const bars = dated.map((c) => ({
    form: c.form,
    from: c.start!.on,
    to: c.end.on,
    days: c.days!,
    decided: c.end.decided,
    withI485: c.start!.how === "with-i485",
  }));
  const steps = new Map<string, TogetherStep>();
  for (const c of dated) {
    for (const m of c.marks) {
      if (m.on < from) continue;
      const decision = m.kind === "decision";
      const label = decision ? (c.decision?.word ?? m.label) : m.label;
      const key = `${m.on}|${m.code ?? ""}|${label}`;
      const held = steps.get(key);
      if (held) {
        if (!held.forms.includes(c.form)) held.forms.push(c.form);
      } else steps.set(key, { on: m.on, day: daysBetween(from, m.on), forms: [c.form], label, code: m.code, decision });
    }
  }
  const offices: Together["offices"] = [];
  for (const c of dated) {
    if (!c.office) continue;
    const held = offices.find((o) => o.name === c.office);
    if (held) held.forms.push(c.form);
    else offices.push({ name: c.office, forms: [c.form] });
  }
  return {
    from,
    to,
    days: daysBetween(from, to),
    decided: dated.every((c) => c.end.decided),
    bars,
    steps: [...steps.values()].sort((a, b) => a.on.localeCompare(b.on)),
    offices,
    source: dated[0]!.source,
  };
}

const count = (n: number): string => n.toLocaleString("en-US");
const daysWord = (n: number): string => `${count(n)} ${n === 1 ? "day" : "days"}`;
const span = (t: Together): string => (t.decided ? "from the first filing to the last decision" : `and counting, since ${shortDate(t.from)}`);

/** What the picture shows, in words, for a screen reader. */
export function togetherAlt(t: Together): string {
  const bars = t.bars.map((b) => `${b.form} ${b.decided ? "took" : "has waited"} ${daysWord(b.days)}`);
  return `Picture of a ${t.source === "account" ? "USCIS" : "green card"} timeline. ${daysWord(t.days)} ${span(t)}. ${bars.join(". ")}. ${FOOT_LINE}`;
}

const X0 = CONTENT.x;
const CW = CONTENT.width;
const X1 = X0 + CW;
const LABEL_W = 190;
const BAR_H = 56;
const DATE_W = 270;

export function layoutTogether(t: Together): PictureLayout {
  const p = pen();
  let y = p.title(CONTENT.top, t.source === "account" ? "My USCIS timeline" : "My green card timeline", 84, 56);
  y = p.figure(y + 40, count(t.days), t.days === 1 ? "day" : "days", [span(t)]);

  // One line of days for every form: the first day at the left, the last at the right.
  y += 62;
  p.text(X0 + LABEL_W, y, shortDate(t.from) ?? t.from, "body", 28, C.muted);
  p.text(X1, y, t.decided ? (shortDate(t.to) ?? t.to) : `Today, ${shortDate(t.to) ?? t.to}`, "body", 28, C.muted, "right");
  y += 18;
  p.rect(X0, y, CW, 3, C.ink);
  y += 3;
  const room = CW - LABEL_W;
  const at = (day: string) => X0 + LABEL_W + (room * daysBetween(t.from, day)) / Math.max(1, t.days);
  for (const b of t.bars) {
    y += 22;
    let size = 36;
    while (size > 24 && textWidth("heading", size, b.form) > LABEL_W - 16) size -= 2;
    p.text(X0, y + 40, b.form, "heading", size, C.ink);
    const x = at(b.from);
    const w = Math.max(10, at(b.to) - x);
    p.rect(x, y, w, BAR_H, b.decided ? C.good : C.warn, C.ink, 3);
    const words = b.decided ? daysWord(b.days) : `${daysWord(b.days)} so far`;
    const wide = textWidth("bold", 30, words);
    // Inside the bar when it fits, else beside it on whichever side has room.
    if (wide + 36 <= w) p.text(x + 18, y + 39, words, "bold", 30, C.ink);
    else if (x + w + 16 + wide <= X1) p.text(x + w + 16, y + 39, words, "bold", 30, C.ink);
    else p.text(x - 16, y + 39, words, "bold", 30, C.ink, "right");
    y += BAR_H;
  }
  const small: string[] = [];
  const beside = t.bars.filter((b) => b.withI485).map((b) => b.form);
  if (beside.length > 0) small.push(`The ${beside.join(" and the ")} ${beside.length === 1 ? "is" : "are"} counted from the I-485's filing.`);
  for (const o of t.offices) small.push(`${o.forms.join(", ")}: ${o.name}`);
  y += 12;
  for (const line of small) y = p.lines(X0, y + 40, line, "body", 28, C.soft, CW, 38);

  // Every step by date, with its day number and the form it belongs to.
  y += 84;
  p.text(X0, y, "Each step, by date", "heading", 40, C.ink);
  y += 22;
  p.rect(X0, y, CW, 3, C.ink);
  y += 3;
  const shown = t.steps.slice(-MAX_STEPS);
  const hidden = t.steps.length - shown.length;
  if (hidden > 0) {
    y += 52;
    p.text(X0, y, `And ${hidden} earlier ${hidden === 1 ? "step" : "steps"}, not shown`, "body", 30, C.muted);
    y += 22;
    p.rect(X0, y, CW, 2, C.rule);
    y += 2;
  }
  for (const s of shown) {
    const top = y;
    const base = top + 54;
    p.text(X0, base, shortDate(s.on) ?? s.on, "bold", 32, C.ink);
    p.text(X1, base, `Day ${count(s.day)}`, "bold", 30, C.muted, "right");
    let x = X0 + DATE_W;
    for (const form of s.forms) {
      const w = textWidth("bold", 28, form) + 28;
      p.rect(x, top + 20, w, 46, C.tint);
      p.text(x + 14, top + 53, form, "bold", 28, C.ink);
      x += w + 12;
    }
    const mark = s.decision ? 40 : 0;
    if (s.decision) p.rect(X0 + DATE_W, base + 26, 24, 24, C.good, C.ink, 2);
    const words = s.code ? `${s.code}: ${s.label === NO_READING ? "no meaning known yet" : s.label}` : s.label;
    const lines = wrapText("bold", 32, words, CW - DATE_W - mark);
    lines.forEach((l, i) => p.text(X0 + DATE_W + mark, base + 50 + i * 42, l, "bold", 32, s.decision ? C.goodInk : C.ink));
    y = base + 50 + (lines.length - 1) * 42 + 26;
    p.rect(X0, y, CW, 2, C.rule);
    y += 2;
  }
  const from = t.source === "account" ? "From my own USCIS account updates." : "From my own case timeline.";
  const codes = t.steps.some((s) => s.code) ? " A code isn't a decision: USCIS decides a case in a notice." : "";
  y = p.lines(X0, y + 60, `${from}${codes}`, "body", 26, C.muted, CW, 36);
  return framePicture(p.ops, y, { left: FOOT_LINE });
}

/** The dates of the labor steps a case holds before its first petition. */
export interface LaborDates {
  pwdFilingDate?: string | null;
  pwdDeterminationDate?: string | null;
  eta9089FilingDate?: string | null;
  eta9089CertificationDate?: string | null;
  /** The step the case is at: a labor step with no decision counts as waiting only while the case is at it. */
  caseStatus?: string | null;
}

/**
 * The wage request and the PERM as cards, so a case's own picture starts where its road did. One with no decision day is
 * left out once the case is past it or closed: it may have been denied or withdrawn, and "waiting" would be untrue.
 */
export function laborCards(c: LaborDates, today: string): TimelineCard[] {
  const one = (form: string, name: string, filed: string | null | undefined, done: string | null | undefined, word: string, at: string): TimelineCard[] => {
    if (!filed || filed > today) return [];
    const decided = done && done >= filed && done <= today ? done : null;
    if (!decided && c.caseStatus !== at) return [];
    const end = decided ?? today;
    return [
      {
        form,
        name,
        office: null,
        start: { on: filed, how: "filed" },
        end: { on: end, decided: decided !== null },
        days: daysBetween(filed, end),
        marks: [
          { on: filed, code: null, label: "Filed", kind: "step" },
          ...(decided ? [{ on: decided, code: null, label: word, kind: "decision" as const }] : []),
        ],
        quiet: null,
        source: "timeline",
        decision: { word, noun: word.toLowerCase() },
      },
    ];
  };
  return [
    ...one("Wage", "Prevailing wage request", c.pwdFilingDate, c.pwdDeterminationDate, "Wage issued", "pwd"),
    ...one("PERM", "Labor certification", c.eta9089FilingDate, c.eta9089CertificationDate, "Certified", "eta9089"),
  ];
}
