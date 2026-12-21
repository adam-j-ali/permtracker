/**
 * A shareable picture of one form's road, from a person's own USCIS account updates (the account reader's paste,
 * src/lib/uscis/accountReader.ts) or their own saved green card timeline (convex/lib/communityTimeline.ts).
 *
 * This file is the picture's words and dates only, one card per form: the days in process, the office, each update by
 * date with its code and plain meaning, and the longest stretch with no visible movement. The layout
 * (src/lib/timelinePictureLayout.ts) places them, and two painters draw the same layout: a canvas for the PNG a person
 * saves or shares, and an SVG for the example on the pages that link here.
 *
 * NEVER A RECEIPT NUMBER OR A NAME. Nothing typed by a person reaches a card: the forms, offices, step names and code
 * readings come from the site's own lists, the dates are checked days, and a code is held to TYPED_CODE (2 to 6
 * letters and digits), too short to carry a receipt number. A test feeds a receipt and a name through and reads every
 * word the picture draws.
 *
 * Every word is ASCII: the picture's fonts (public/fonts, the same files the social cards use) carry ASCII only.
 */
import { DATE_FIELDS, EVENT_FORMS, I140_CENTERS, TYPED_CODE, type EventFormId, type TimelineFields } from "@/lib/communityTimeline";
import { NOT_LISTED, accountCode } from "@/lib/uscis/accountCodes";
import type { ReadCase } from "@/lib/uscis/accountReader";
import { BLOCK_FORM_WORDS } from "@/lib/uscisSample";
import { isCenter, officeByCode, officePlace } from "@/lib/uscisOffices";
import { daysBetween } from "@/lib/time";
import { longDate } from "@convex/lib/months";

/** The picture's foot and the last sentence of its description. */
export const FOOT_LINE = "Track your case free at permtracker.app";

export type PictureSource = "account" | "timeline";

/** One dated point on a card: an account update (with its code), a step of the person's own timeline, or the decision. */
export interface PictureMark {
  on: string;
  /** The account's code, when the update carried one. */
  code: string | null;
  /** The code's plain meaning, or the step's name. */
  label: string;
  kind: "update" | "step" | "decision";
}

/** The longest run of days between two dated points with nothing visible between them. */
export interface PictureQuiet {
  from: string;
  to: string;
  days: number;
  /** True when it runs to today on a case that isn't decided: the stretch is still going. */
  ongoing: boolean;
}

/** How a card's first day is known. */
export type StartHow = "received" | "filed" | "first-update" | "with-i485";

export interface TimelineCard {
  /** "I-485", or "Your case" when the paste named no form. */
  form: string;
  /** The form as people know it ("Green card"), or null. */
  name: string | null;
  office: string | null;
  start: { on: string; how: StartHow } | null;
  /** The decision day, or today on a case that isn't decided. */
  end: { on: string; decided: boolean };
  /** Days from the start to the end; null when the start isn't known. */
  days: number | null;
  /** Every dated point, oldest first. */
  marks: PictureMark[];
  quiet: PictureQuiet | null;
  source: PictureSource;
  /** Set on the pages' example picture, which says so on its face. */
  example?: boolean;
  /** How a decided card's decision is named, when it isn't an approval ("Certified", counted "to certification"). */
  decision?: { word: string; noun: string };
}

/** Words for a code we have no meaning for yet: the account reader's own. */
export const NO_READING = NOT_LISTED;

/** Strip accents and drop anything else outside printable ASCII, so the picture's fonts draw every letter. */
export function asciiOnly(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/[^\x20-\x7e]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const capital = (s: string): string => (s ? s[0]!.toUpperCase() + s.slice(1) : s);

/** "I-485" to "Green card", from the one list of how people name the forms (src/lib/uscisSample.ts). */
export function formName(form: string): string | null {
  const words = BLOCK_FORM_WORDS[form];
  if (words) return capital(asciiOnly(words));
  const listed = EVENT_FORMS.find((f) => f.label === form || f.label.startsWith(`${form} `));
  return listed && listed.label !== form ? asciiOnly(listed.label) : null;
}

/** An office's name for a picture: "Hartford, Connecticut field office", or a center's own name. */
export function officeWords(code: string | null | undefined): string | null {
  const o = code ? officeByCode(code) : undefined;
  if (!o) return null;
  return asciiOnly(isCenter(o) ? o.name : `${officePlace(o)} field office`);
}

const codeLabel = (code: string): string => asciiOnly(accountCode(code)?.short ?? NO_READING);

/**
 * The longest stretch between consecutive dated points, oldest first on a tie. `points` need not be sorted or
 * distinct. A stretch ending on `openEnd` (today, on a case not yet decided) is still going.
 */
export function longestQuiet(points: readonly string[], openEnd: string | null = null): PictureQuiet | null {
  const days = [...new Set(points)].sort();
  let best: PictureQuiet | null = null;
  for (let i = 1; i < days.length; i++) {
    const gap = daysBetween(days[i - 1]!, days[i]!);
    if (!Number.isFinite(gap) || gap <= 0) continue;
    if (!best || gap > best.days) best = { from: days[i - 1]!, to: days[i]!, days: gap, ongoing: openEnd !== null && days[i] === openEnd };
  }
  return best;
}

interface CardParts {
  form: string;
  name: string | null;
  office: string | null;
  start: { on: string; how: StartHow } | null;
  decidedOn: string | null;
  marks: PictureMark[];
  source: PictureSource;
}

/** Days, end and the quiet stretch, the same way for both sources. Points after a decision never count as waiting. */
function finish(p: CardParts, today: string): TimelineCard {
  const marks = [...p.marks].sort((a, b) => a.on.localeCompare(b.on) || a.label.localeCompare(b.label));
  const last = marks.length > 0 ? marks[marks.length - 1]!.on : null;
  const endOn = p.decidedOn ?? [today, last ?? today].sort().at(-1)!;
  const end = { on: endOn, decided: p.decidedOn !== null };
  const days = p.start ? daysBetween(p.start.on, end.on) : null;
  const inWindow = marks.map((m) => m.on).filter((d) => d <= end.on && (!p.start || d >= p.start.on));
  const points = [...(p.start ? [p.start.on] : []), ...inWindow, ...(inWindow.length > 0 || p.start ? [end.on] : [])];
  // A decided case with nothing between its first and last day has no stretch to name: it would only repeat the days.
  // One still waiting keeps it, because "nothing since filing, and counting" is the news.
  const quiet = end.decided && new Set(points).size < 3 ? null : longestQuiet(points, end.decided ? null : end.on);
  return {
    form: p.form,
    name: p.name,
    office: p.office,
    start: p.start,
    end,
    days: days !== null && Number.isFinite(days) && days >= 0 ? days : null,
    marks,
    quiet,
    source: p.source,
  };
}

/**
 * One card per case the account reader found. The paste's receipt number and anything else in it never reach a card:
 * only the form, the center's code, the received day and each update's day and code are read.
 */
export function picturesFromAccount(cases: readonly ReadCase[], today: string): TimelineCard[] {
  return cases
    .filter((c) => c.updates.length > 0 || c.receivedOn)
    .map((c) => {
      const form = c.formLabel && /^I-\d{3}[A-Z]?$/.test(c.formLabel) ? c.formLabel : "Your case";
      const marks: PictureMark[] = c.updates.flatMap((u) => {
        const code = u.code && TYPED_CODE.test(u.code) ? u.code : null;
        return code ? [{ on: u.on, code, label: codeLabel(code), kind: "update" as const }] : [];
      });
      const first = marks.length > 0 ? [...marks].sort((a, b) => a.on.localeCompare(b.on))[0]!.on : null;
      const start = c.receivedOn ? { on: c.receivedOn, how: "received" as const } : first ? { on: first, how: "first-update" as const } : null;
      return finish(
        { form, name: form === "Your case" ? null : formName(form), office: officeWords(c.center), start, decidedOn: null, marks, source: "account" },
        today,
      );
    });
}

const DATE_LABEL = new Map<string, string>(DATE_FIELDS.map((f) => [f.id, f.label]));
const step = (on: string | undefined, label: string, kind: PictureMark["kind"] = "step"): PictureMark[] => (on ? [{ on, code: null, label, kind }] : []);

/**
 * One card per form a saved timeline (validated) has dates for. The work permit and travel document are counted from
 * the I-485's filing, as the office lists count them (OFFICE_STOPS), and the card says so.
 */
export function picturesFromTimeline(t: TimelineFields, today: string): TimelineCard[] {
  const events = t.accountEvents ?? [];
  const updatesOn = (form: EventFormId): PictureMark[] =>
    events.flatMap((e) => (e.form === form && e.code && TYPED_CODE.test(e.code) ? [{ on: e.on, code: e.code, label: codeLabel(e.code), kind: "update" as const }] : []));
  const rfes = [
    ...(t.rfeForm ? [{ form: t.rfeForm, issuedOn: t.rfeIssuedOn, respondedOn: t.rfeRespondedOn }] : []),
    ...(t.moreRfes ?? []).map((r) => ({ form: r.form, issuedOn: r.issuedOn, respondedOn: r.respondedOn })),
  ];
  const rfeMarks = (form: "i140" | "i485"): PictureMark[] =>
    rfes.filter((r) => r.form === form).flatMap((r) => [...step(r.issuedOn, "Evidence request issued"), ...step(r.respondedOn, "Evidence request answered")]);
  const consular = t.route === "consular";
  const cards: CardParts[] = [];

  if (t.i130FiledOn || t.i130ApprovedOn) {
    cards.push({
      form: "I-130",
      name: formName("I-130"),
      office: null,
      start: t.i130FiledOn ? { on: t.i130FiledOn, how: "filed" } : null,
      decidedOn: t.i130ApprovedOn ?? null,
      marks: [...step(t.i130FiledOn, "Filed"), ...step(t.i130ApprovedOn, "Approved", "decision")],
      source: "timeline",
    });
  }
  const i140Updates = updatesOn("i140");
  if (t.i140FiledOn || t.i140ApprovedOn || i140Updates.length > 0) {
    const center = I140_CENTERS.find((c) => c.id === t.i140Center && c.id !== "other");
    cards.push({
      form: "I-140",
      name: formName("I-140"),
      office: center ? asciiOnly(center.label) : null,
      start: t.i140FiledOn ? { on: t.i140FiledOn, how: "filed" } : null,
      decidedOn: t.i140ApprovedOn ?? null,
      marks: [
        ...step(t.i140FiledOn, "Filed"),
        ...step(t.premiumOn, "Premium processing requested"),
        ...rfeMarks("i140"),
        ...i140Updates,
        ...step(t.i140ApprovedOn, "Approved", "decision"),
      ],
      source: "timeline",
    });
  }
  if (consular) {
    if (t.interviewOn || t.greenCardOn) {
      cards.push({
        form: "Immigrant visa",
        name: "At the consulate",
        office: null,
        start: null,
        decidedOn: t.greenCardOn ?? null,
        marks: [...step(t.interviewOn, "Interview"), ...step(t.greenCardOn, "Immigrant visa issued", "decision")],
        source: "timeline",
      });
    }
    return cards.map((c) => finish(c, today));
  }

  const i485Updates = updatesOn("i485");
  const i485Start = t.i485FiledOn ? { on: t.i485FiledOn, how: "filed" as const } : null;
  if (t.i485FiledOn || t.biometricsOn || t.interviewOn || t.greenCardOn || t.officeMovedOn || i485Updates.length > 0) {
    cards.push({
      form: "I-485",
      name: formName("I-485"),
      office: officeWords(t.fieldOffice) ?? officeWords(t.i485Center),
      start: i485Start,
      decidedOn: t.greenCardOn ?? null,
      marks: [
        ...step(t.i485FiledOn, "Filed"),
        ...step(t.biometricsOn, DATE_LABEL.get("biometricsOn") ?? "Biometrics appointment"),
        ...step(t.officeMovedOn, "Moved to a field office"),
        ...rfeMarks("i485"),
        ...step(t.interviewOn, "Interview"),
        ...i485Updates,
        ...step(t.greenCardOn, "Approved", "decision"),
        ...step(t.cardArrivedOn, "Card arrived in the mail"),
      ],
      source: "timeline",
    });
  }
  const companion = (form: "I-765" | "I-131" | "I-485J", id: EventFormId, approvedOn: string | undefined) => {
    const updates = updatesOn(id);
    if (!approvedOn && updates.length === 0) return;
    cards.push({
      form,
      name: formName(form),
      office: null,
      start: i485Start ? { on: i485Start.on, how: "with-i485" } : null,
      decidedOn: approvedOn ?? null,
      marks: [...updates, ...step(approvedOn, "Approved", "decision")],
      source: "timeline",
    });
  };
  companion("I-765", "i765", t.eadOn);
  companion("I-131", "i131", t.apOn);
  companion("I-485J", "i485j", t.i485jApprovedOn);
  return cards.map((c) => finish(c, today));
}

const plural = (n: number, one: string, many: string): string => (n === 1 ? one : many);
/** "3 updates" for a pasted account history; "3 steps" for a saved timeline, whose points are the person's own steps. */
const pointsWord = (card: TimelineCard, n: number): string =>
  card.source === "account" ? plural(n, "update", "updates") : plural(n, "step", "steps");

/**
 * The card's big figure and the line under it: the days in process and what they count, or, with no first day known,
 * the number of dated points.
 */
export function figureOf(card: TimelineCard): { value: string; unit: string; line: string } {
  const visa = card.form === "Immigrant visa";
  if (card.days === null || !card.start) {
    const n = card.marks.length;
    const line = card.end.decided ? `${visa ? "issued" : "approved"} on ${longDate(card.end.on)}` : "on this case so far";
    return { value: String(n), unit: pointsWord(card, n), line };
  }
  const value = card.days.toLocaleString("en-US");
  const unit = plural(card.days, "day", "days");
  if (card.end.decided) {
    const to = card.decision?.noun ?? (visa ? "the visa" : "approval");
    return { value, unit, line: card.start.how === "with-i485" ? `from the I-485 filing to ${to}` : `from filing to ${to}` };
  }
  const from = longDate(card.start.on) ?? card.start.on;
  const line = {
    received: `since USCIS received it on ${from}`,
    filed: `since it was filed on ${from}`,
    "with-i485": `since the I-485 was filed on ${from}`,
    "first-update": `since the first update on ${from}`,
  }[card.start.how];
  return { value, unit, line };
}

/** The small print at the card's foot: where the dates came from, and that a code isn't a decision. */
export function sourceLine(card: TimelineCard): string {
  const from = card.example ? "Example case." : card.source === "account" ? "From my own USCIS account updates." : "From my own case timeline.";
  const codes = card.marks.some((m) => m.code) ? " A code isn't a decision: USCIS decides a case in a notice." : "";
  return `${from}${codes}`;
}

/** The alt text: what the picture shows, a short sentence for each part. */
export function pictureAlt(card: TimelineCard): string {
  const what = card.form === "Your case" ? "a USCIS case" : `the ${card.form}`;
  const fig = figureOf(card);
  const n = card.marks.length;
  const q = card.quiet;
  const sentences = [
    `${card.example ? "An example picture" : "Picture"} of ${what} timeline`,
    card.days !== null ? `${fig.value} ${fig.unit} ${fig.line}` : null,
    card.office ? `At the ${card.office}` : null,
    `${n} ${pointsWord(card, n)}`,
    q ? `The longest stretch with no visible movement is ${q.days} days, from ${longDate(q.from)} to ${q.ongoing ? "today" : longDate(q.to)}` : null,
    FOOT_LINE,
  ];
  return sentences.filter((s): s is string => s !== null).join(". ");
}

/** The pages' example: a made-up I-485, labelled as one on its face. Fixed days, so the server and the browser agree. */
export function exampleCard(): TimelineCard {
  const card = picturesFromAccount(
    [
      {
        receipt: null,
        formLabel: "I-485",
        form: "i485",
        center: "NBC",
        receivedOn: "2026-01-12",
        updates: [
          { on: "2026-01-14", code: "IAF" },
          { on: "2026-01-30", code: "IMAG" },
          { on: "2026-02-20", code: "FTA0" },
          { on: "2026-07-09", code: "BB" },
          { on: "2026-09-02", code: "FJ" },
        ],
      },
    ],
    "2026-10-20",
  )[0]!;
  return { ...card, example: true };
}
