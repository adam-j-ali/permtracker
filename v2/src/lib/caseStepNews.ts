/**
 * What changed lately for a saved case's pending USCIS step, one short line each: its posted time went up or down in
 * USCIS's newest posting, its form's cases that have waited over a year when this one has too, its field office's
 * I-130 pace, and this week's approvals against last week's. A line shows only when it's about this case's own step.
 *
 * The figures come beside the step's cutoff (/api/uscis-inquiry), about everyone's cases; what's this case's own (how
 * long it has waited) is worked out in the page (src/lib/caseInquiry.ts). `whose` is "your" on the person's own road
 * and "this" on a client's case, where a line that names the client's office is marked for the privacy mask.
 */
import { longDate } from "@convex/lib/months";
import { withIoeNumbers } from "@convex/lib/receiptWords";
import { inquiryOfficeAt, stepWords, type Segment, type StepInquiry } from "@/lib/caseInquiry";
import { formatInt } from "@/lib/format";
import { I130_MOVED_ID } from "@/lib/i130Moved";
import { I485_KINDS_LINE, mixesKinds } from "@/lib/i485Kinds";
import { longWaitsShare } from "@/lib/longWaits";
import { officeByCode, officeHref, theOffice } from "@/lib/uscisOffices";
import { monthsLabel, monthsPhrase, quarterMonths } from "@/lib/uscisQuarterlyShape";
import { weekSentence } from "@/lib/uscisWeeks";

export interface NewsLine {
  key: "moved" | "over" | "office" | "week";
  segments: Segment[];
  links?: { href: string; label: string }[];
}

const day = (iso: string) => longDate(iso) ?? iso;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "up from 9.5 to 11 months", the one way every posted move is said on a case. */
const moveOf = (m: { before: number; now: number }) => `${m.now > m.before ? "up" : "down"} from ${monthsLabel(m.before)} to ${monthsPhrase(m.now)}`;

export function stepNewsLines(s: StepInquiry, whose: "your" | "this"): NewsLine[] {
  if (s.kind === "unreadable" || !s.news) return [];
  const { moved, over, office, week } = s.news;
  const what = stepWords(s, whose);
  const lines: NewsLine[] = [];
  if (moved && moved.rows.length > 0) {
    const first = moved.rows[0]!;
    // One figure for the step only when every office it could sit at moved alike; else each office that moved is named.
    const offices = s.kind === "byOffice" ? s.parts.length : s.offices.length;
    const one = moved.rows.length === offices && moved.rows.every((r) => r.before === first.before && r.now === first.now);
    const head = `USCIS's posted time for ${what} went `;
    const tail = ` in its ${day(s.published)} posting.`;
    lines.push({
      key: "moved",
      segments: one
        ? [{ text: `${head}${moveOf(first)}${tail}` }]
        : [
            { text: head },
            ...moved.rows.flatMap((r, i) => [
              { text: `${moveOf(r)} at ${inquiryOfficeAt({ office: r.office, label: r.label })}`, private: true },
              { text: i === moved.rows.length - 1 ? tail : ", and " },
            ]),
          ],
    });
  }
  if (over && s.overYear) {
    lines.push({ key: "over", segments: [{ text: `${cap(what)} has waited over a year. So have ${longWaitsShare(over)} of the ${withIoeNumbers(`${s.form}s`)} open now.${mixesKinds(s.form) ? ` ${I485_KINDS_LINE}` : ""}` }] });
  }
  const at = office ? officeByCode(office.code) : undefined;
  if (office && at) {
    lines.push({
      key: "office",
      segments: [
        { text: cap(theOffice(at)), private: true },
        { text: ` decided ${formatInt(office.decided)} I-130s in ${quarterMonths(office.fy, office.quarter)} and had ${formatInt(office.pending)} waiting at the end.` },
      ],
      links: [
        { href: `${officeHref(office.code)}#i130`, label: "This office's I-130s" },
        { href: `/uscis-processing-times/i-130#${I130_MOVED_ID}`, label: "Why I-130s moved to field offices" },
      ],
    });
  }
  if (week) {
    lines.push({
      key: "week",
      segments: [{ text: weekSentence({ form: s.form, approved: week }, day(week.through)) }],
    });
  }
  return lines;
}
