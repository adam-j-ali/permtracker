/**
 * The note on a form's page when USCIS stops or slows approving it, and when it starts again ('uscis_form_pace',
 * written nightly by scripts/ingest_uscis_sample.py from scripts/lib_form_pace.py, which decides when there is one).
 * What, since when, for how many working days and against what's usual: never why, and never what to do. One place for
 * the words, so a page, the API, the assistant and the bot say the same.
 */
import { formatInt } from "@convex/lib/format";
import { longDate } from "@convex/lib/months";
import { daysBetween } from "@convex/lib/time";

export interface FormPace {
  kind: "stopped" | "slowed";
  /** The first and last working day it held, and how many there were. */
  since: string;
  through: string;
  days: number;
  approved: number;
  /** What those same days usually bring. */
  usual: number;
  /** The day approvals came back; null while it holds. */
  again: string | null;
}

export interface FormPaceDoc {
  as_of: string;
  judged_to: string | null;
  forms: Record<string, FormPace>;
}

/** A document older than this says nothing: the load stopped, and "since" would run on without being checked. */
const STALE_DAYS = 5;

export function paceOf(doc: FormPaceDoc | null, form: string, today: string): FormPace | null {
  return doc && daysBetween(doc.as_of, today) <= STALE_DAYS ? (doc.forms[form] ?? null) : null;
}

const day = (iso: string) => longDate(iso) ?? iso;

/** Two figures of a usual count: it's a median, and "about 3,812" says more than it knows. */
function about(n: number): string {
  const step = 10 ** Math.max(0, String(Math.round(n)).length - 2);
  return formatInt(Math.round(n / step) * step);
}

export function paceTitle(form: string, p: FormPace): string {
  if (p.again) return p.kind === "stopped" ? `USCIS started approving ${form}s again on ${day(p.again)}` : `${form} approvals have picked up again since ${day(p.again)}`;
  return `${form} approvals have ${p.kind === "stopped" ? "almost stopped" : "slowed"} since ${day(p.since)}`;
}

export function paceSentence(form: string, p: FormPace): string {
  const was = p.again ? `They had ${p.kind === "stopped" ? "almost stopped" : "slowed"} for ${p.days} working days. From` : `In the ${p.days} working days from`;
  return `${was} ${day(p.since)} to ${day(p.through)}, the receipts we check show ${formatInt(p.approved)} ${form}s approved. Those days usually bring about ${about(p.usual)}.${p.again ? "" : " The days since are still being counted."}`;
}
