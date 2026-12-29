/**
 * Trips pasted as text: from a spreadsheet, a note, or CBP's travel history page, which lists one day a line with
 * Arrival or Departure beside it. Read in the browser only. A line with two dates is a trip (the day left, then the day
 * back); a line with one date and Arrival or Departure is one end, paired with the next arrival after it. Numbers like
 * 03/04/2025 are read in the order the paste shows elsewhere (a part over 12), else the person is asked. Two-digit
 * years are refused, as everywhere (parsePastedDate).
 */
import type { Trip } from "@/lib/perm";

import { parsePastedDate } from "./pastedDate";

export type DayOrder = "month-first" | "day-first";

export interface UnreadLine {
  line: string;
  why: string;
}

export interface PastedTrips {
  trips: Trip[];
  unread: UnreadLine[];
  /** The paste holds dates like 03/04/2025 that could be either order: nothing was read until the person says. */
  needsOrder: boolean;
}

const NUMERIC = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/;
const DATES = /\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{4}|[A-Za-z]{3,9}\.? \d{1,2}(?:st|nd|rd|th)?,? \d{4}|\d{1,2}(?:st|nd|rd|th)?[ -][A-Za-z]{3,9}\.?,?[ -]\d{4}/g;
const ARRIVAL = /\barriv|\barr\b/i;
const DEPARTURE = /\bdepart|\bdep\b/i;

/** The order the paste's own numbers settle: a part over 12 is a day. Null when nothing does, or both ways do. */
function orderOf(tokens: readonly string[]): { order: DayOrder | null; ambiguous: boolean } {
  let monthFirst = false;
  let dayFirst = false;
  let ambiguous = false;
  for (const t of tokens) {
    const m = NUMERIC.exec(t);
    if (!m) continue;
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (b > 12) monthFirst = true;
    else if (a > 12) dayFirst = true;
    else if (a !== b) ambiguous = true;
  }
  const order = monthFirst === dayFirst ? null : monthFirst ? "month-first" : "day-first";
  return { order, ambiguous: ambiguous || (monthFirst && dayFirst) };
}

function dayOf(token: string, order: DayOrder): string | null {
  const m = NUMERIC.exec(token);
  if (m) return parsePastedDate(order === "month-first" ? `${m[1]}/${m[2]}/${m[3]}` : `${m[2]}/${m[1]}/${m[3]}`);
  return parsePastedDate(token) ?? parsePastedDate(token.replace(/-/g, " "));
}

export function readPastedTrips(text: string, chosen: DayOrder | null = null): PastedTrips {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => /\d/.test(l));
  const found = lines.map((line) => ({ line, tokens: line.match(DATES) ?? [] }));
  const settled = orderOf(found.flatMap((f) => f.tokens));
  const order = chosen ?? settled.order;
  if (!order && settled.ambiguous) return { trips: [], unread: [], needsOrder: true };

  const trips: Trip[] = [];
  const unread: UnreadLine[] = [];
  const ends: { line: string; day: string; arrival: boolean }[] = [];
  for (const { line, tokens } of found) {
    const days = tokens.map((t) => dayOf(t, order ?? "month-first"));
    const [first, second] = days;
    const arrival = ARRIVAL.test(line);
    if (days.length === 2 && first && second) {
      if (second < first) unread.push({ line, why: "The day back is before the day you left" });
      else trips.push({ left: first, returned: second });
    } else if (days.length === 1 && first && arrival !== DEPARTURE.test(line)) {
      ends.push({ line, day: first, arrival });
    } else {
      unread.push({ line, why: days.some((d) => !d) ? "Not a real date" : "Needs two dates, or one with Arrival or Departure" });
    }
  }

  // On one day the order follows from where the person is: with a trip open the arrival comes first (back, and perhaps
  // gone again), else the departure (a day trip).
  const days = [...new Set(ends.map((e) => e.day))].sort();
  let out: (typeof ends)[number] | null = null;
  for (const day of days) {
    const left = ends.filter((e) => e.day === day);
    while (left.length > 0) {
      const wanted = left.findIndex((e) => e.arrival === (out !== null));
      const [end] = left.splice(Math.max(0, wanted), 1) as [(typeof ends)[number]];
      if (!end.arrival) {
        if (out) unread.push({ line: out.line, why: "No arrival after this departure" });
        out = end;
      } else if (out) {
        trips.push({ left: out.day, returned: end.day });
        out = null;
      } else {
        unread.push({ line: end.line, why: "No departure before this arrival" });
      }
    }
  }
  if (out) unread.push({ line: out.line, why: "No arrival after this departure" });
  return { trips: trips.sort((a, b) => (a.left < b.left ? -1 : 1)), unread, needsOrder: false };
}
