/**
 * One tracker beside this one (/compare/[tracker]): what sets the two apart, and the questions people type about it
 * ("CaseSignal for Android", "a free alternative to Lawfully"). Everything is read from the marks both already carry,
 * so a page can't say something the grid on /compare doesn't.
 */
import { androidAnswer, iphoneAnswer, phoneKind } from "./phones";
import { PERM_TRACKER, ROWS, type Mark, type RowKey, type Tracker } from "./trackers";

/** How PERM Tracker is used on a phone, in one sentence every page shares. */
export const OUR_PHONE_LINE =
  "PERM Tracker is free and works in the browser on Android, iPhone and computers, and you can add it to your home screen like an app";

export interface PairRow {
  key: RowKey;
  label: string;
  theirs: { mark: Mark; note?: string; url?: string; quote?: string };
  ours: { mark: Mark; note?: string };
}

export function pairRows(t: Tracker): PairRow[] {
  return ROWS.map(({ key, label }) => {
    const a = t.cells[key];
    const b = PERM_TRACKER.cells[key];
    return {
      key,
      label,
      theirs: { mark: a.mark, note: a.note, url: a.evidence?.url, quote: a.evidence?.quote },
      ours: { mark: b.mark, note: b.note },
    };
  });
}

/** The page's search description: the answer's first sentence, then what the page compares. At most 155 characters. */
export function alternativeDescription(t: Tracker): string {
  return `${alternativeAnswer(t).split(". ")[0]}. What it costs, what it does that we don't, and what PERM Tracker does free.`;
}

/** What this site does that the other doesn't: rows we answer yes and it answers no. An unread mark is never a no. */
export const oursAlone = (rows: readonly PairRow[]): PairRow[] => rows.filter((r) => r.ours.mark === "yes" && r.theirs.mark === "no");

export function alternativeTitle(t: Tracker): string {
  if (phoneKind(t.slug) === "iphoneOnly") {
    // A long app name drops the article, so the title still fits a search result's 60 characters.
    const full = `${t.name} for Android? A Free Alternative`;
    return full.length <= 60 ? full : `${t.name} for Android? Free Alternative`;
  }
  return `${t.name} Alternative: Free, on Any Phone`;
}

/** The answer under the heading: where it works, then where this one does. */
export function alternativeAnswer(t: Tracker): string {
  const kind = phoneKind(t.slug);
  if (kind === "iphoneOnly") return `${t.name} is on iPhone only. ${OUR_PHONE_LINE}.`;
  if (kind === "androidNamed") return `${t.name} has an iPhone app. Its privacy policy names an Android app too, which we didn't find on Google Play. ${OUR_PHONE_LINE}.`;
  if (kind === "both") return `${t.name} has iPhone and Android apps. ${OUR_PHONE_LINE}.`;
  // A site that installs from the browser, or has something short of an app, says so in its own mark's words.
  const app = t.cells.app;
  return `${t.name} is a website${app.mark === "partial" && app.note ? `. ${app.note}` : " with no phone app we could find"}. ${OUR_PHONE_LINE}.`;
}

/** A label inside a sentence: its first letter lowered, unless it opens with an acronym or a form ("USCIS", "H-1B"). */
const lower = (s: string) => (/^[A-Z][a-z ]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);

export function alternativeFaq(t: Tracker): { q: string; a: string }[] {
  const alone = oursAlone(pairRows(t)).slice(0, 5).map((r) => lower(r.label));
  return [
    { q: `Is ${t.name} on Android?`, a: androidAnswer(t) },
    { q: `Is ${t.name} on iPhone?`, a: iphoneAnswer(t) },
    { q: `Is ${t.name} free?`, a: `${t.price}. That's what its own pages said when we read them.` },
    {
      q: `What's a free alternative to ${t.name}?`,
      a: `${OUR_PHONE_LINE}. ${t.beatsUs.length ? `${t.name} does have things PERM Tracker doesn't. ${t.beatsUs.map((b) => b.split(". ")[0]!).join(". ")}.` : `It suits ${lower(PERM_TRACKER.bestFor)}.`}`,
    },
    ...(alone.length ? [{ q: `What does PERM Tracker have that ${t.name} doesn't?`, a: `From the pages we read: ${alone.join("; ")}.` }] : []),
  ];
}
