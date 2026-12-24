/**
 * One tracker beside this one (/compare/[tracker]): what sets the two apart, and the questions people type about it
 * ("CaseSignal for Android", "a free alternative to Lawfully"). Everything is read from the marks both already carry,
 * so a page can't say something the grid on /compare doesn't.
 */
import { androidAnswer, iphoneAnswer, phoneKind } from "./phones";
import { PERM_TRACKER, ROWS, type Mark, type RowKey, type Tracker } from "./trackers";
import { lowerFirst } from "@convex/lib/format";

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

/** A site's strengths, less any its "does that we don't" list already says (it opens with the same words). */
export const ownStrengths = (t: Pick<Tracker, "strengths" | "beatsUs">): string[] => t.strengths.filter((s) => !t.beatsUs.some((b) => b.startsWith(s.slice(0, 25))));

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

/** The answer under the heading, 25 words at most: where it works, then where this one does. The questions below say more. */
export function alternativeAnswer(t: Tracker): string {
  const kind = phoneKind(t.slug);
  const ours = "PERM Tracker is free in any browser, on a phone or a computer.";
  if (kind === "iphoneOnly") return `${t.name} is on iPhone only. ${ours}`;
  if (kind === "androidNamed") return `${t.name} has an iPhone app, and an Android app we couldn't find. ${ours}`;
  if (kind === "both") return `${t.name} has iPhone and Android apps. ${ours}`;
  // A site that installs from the browser, or has something short of an app, says so in its own question below.
  return t.cells.app.mark === "partial" ? `${t.name} is a website. ${ours}` : `${t.name} is a website with no phone app we found. ${ours}`;
}

export function alternativeFaq(t: Tracker): { q: string; a: string }[] {
  const alone = oursAlone(pairRows(t)).slice(0, 5).map((r) => lowerFirst(r.label));
  return [
    { q: `Is ${t.name} on Android?`, a: androidAnswer(t) },
    { q: `Is ${t.name} on iPhone?`, a: iphoneAnswer(t) },
    { q: `Is ${t.name} free?`, a: `${t.price}. That's what its own pages said when we read them.` },
    {
      q: `What's a free alternative to ${t.name}?`,
      a: `${OUR_PHONE_LINE}. ${t.beatsUs.length ? `${t.name} does have things PERM Tracker doesn't. ${t.beatsUs.map((b) => b.split(". ")[0]!).join(". ")}.` : `It suits ${lowerFirst(PERM_TRACKER.bestFor)}.`}`,
    },
    ...(alone.length ? [{ q: `What does PERM Tracker have that ${t.name} doesn't?`, a: `From the pages we read: ${alone.join("; ")}.` }] : []),
  ];
}
