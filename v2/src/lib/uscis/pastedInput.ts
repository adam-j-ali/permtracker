/**
 * Everything the account reader can tell a person from what they paste or choose: each case with its updates, the
 * office holding it, the letters USCIS made for it, any request for evidence its account lists, when USCIS last touched
 * it, and USCIS's own estimate of the time left. In the browser only.
 *
 * Offices, letters, requests and the last touch are read through the Chrome extension's allowlist (scrub.ts), so a
 * name, an address or an A-Number beside them never reaches the page. An estimate holds none of those: it's read by its
 * own labels, and only numbers, days and USCIS's step names are taken.
 *
 * What a save carries is `reads`: each update's day, form and code, the office (pastedOffice.ts), and USCIS's estimate,
 * the notices' titles and dates and an open request (pastedDetails.ts).
 */
import { addDaysToISO } from "@convex/lib/dateValidation";
import { estimateDays as days, estimateStep as stepName, movedPastUpdates } from "@convex/lib/uscisAccountReads";

import { appointmentsIn, caseStamp, estimateIn, evidenceIn, noticesIn, noticesInDocuments } from "@/lib/extension/uscisRequest";

import { easternDay, momentOf, readSplit, type PastedRead, type ReadCase } from "./accountReader";
import { MAX_SOURCE, problemOf, splitAnswers, type FoundAnswer, type PasteProblem, type PasteSource, type SplitSource } from "./pastedAnswers";
import { withDetails, type EstimateFound } from "./pastedDetails";
import { PASTE_OFFICE_SAVE, officesFound, savesFound } from "./pastedOffice";
import { caseBody, scrubAccount } from "./scrub";

export interface PastedLetter {
  /** The Eastern day USCIS dated it. */
  on: string;
  title: string;
  /** The day of the appointment it sets, when it sets one. */
  appointmentOn: string | null;
}

export interface PastedRequest {
  /** The day the account gives for the answer. The letter's own date is the one that counts. */
  dueOn: string | null;
  answered: boolean;
}

/** USCIS's own estimate for a case, from its account's processing-time answer. */
export interface PastedEstimate {
  receipt: string | null;
  form: string | null;
  /** The step it says comes next, and every step in order, in USCIS's words. */
  nextStep: string | null;
  steps: string[];
  /** Days left to a decision and to the next step, as of the day it was copied. */
  decisionDays: number | null;
  stepDays: number | null;
  /** The days it first gave for the decision, and how many days ago it did: both count down one a day. */
  decisionWas: number | null;
  setDaysAgo: number | null;
  /** The day it was copied, and the day the count comes to from there. */
  copiedOn: string;
  decisionOn: string | null;
  startedOn: string | null;
  /** Whether USCIS marks the case as past its normal time. */
  late: boolean;
}

/** Everything read about one receipt. What an answer said without naming a receipt stands alone, never guessed onto one. */
export interface PastedCase {
  receipt: string | null;
  form: string | null;
  /** Its updates, status and received day, when a case answer or copied lines gave them. */
  read: ReadCase | null;
  /** The day USCIS last touched it, and whether that's newer than its newest update. */
  touched: { on: string; silent: boolean; at?: number | null } | null;
  office: string | null;
  estimate: PastedEstimate | null;
  requests: PastedRequest[];
  letters: PastedLetter[];
}

export interface PasteReading {
  /** Each case with its updates: what the timeline and the pictures are made from. */
  cases: ReadCase[];
  /** The same, with everything else read about each. */
  found: PastedCase[];
  /** What Save to my case carries. */
  reads: PastedRead[];
  /** What couldn't be read, or was cut short, by file; `name` is null for the paste box. */
  problems: { name: string | null; problem: PasteProblem }[];
}

const mask = (receipt: string): string => `${receipt.slice(0, 3)}••••••${receipt.slice(-4)}`;
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Whether an answer is a case's documents: a list of files, each with a type and a day, naming no case itself. */
function documentsOf(value: unknown): unknown[] | null {
  const list = Array.isArray(value) ? value : isObject(value) ? (Array.isArray(value.data) ? value.data : Array.isArray(value.documents) ? value.documents : null) : null;
  if (!list || list.length === 0) return null;
  const files = list.filter((d) => isObject(d) && typeof d.type === "string" && ("createDate" in d || "contentId" in d || "sourceType" in d) && !("eventCode" in d));
  return files.length > 0 ? files : null;
}

/** An answer as the readers take it: a documents list with the receipt its address or file name gives. */
function withItsReceipt(a: FoundAnswer): unknown {
  const files = documentsOf(a.value);
  return files ? { ...(a.receipt ? { receiptNumber: a.receipt } : {}), documents: files } : a.value;
}

function estimateOf(a: FoundAnswer, copiedOn: string): PastedEstimate | null {
  const e = estimateIn(a.value);
  if (!e) return null;
  const steps = (Array.isArray(e.ordered_display_text) ? e.ordered_display_text : []).flatMap((s) => stepName(s) ?? []).slice(0, 12);
  const decisionDays = days(e.overall_days_remaining);
  const decisionWas = days(e.overall);
  return {
    receipt: a.receipt ? mask(a.receipt) : null,
    // Only a naturalization case ends in an oath; for any other the answer itself doesn't say which form it is.
    form: a.form ?? (steps.some((s) => /\boath\b/i.test(s)) ? "N-400" : null),
    nextStep: stepName(e.display_text),
    steps,
    decisionDays,
    stepDays: days(e.milestone_days_remaining),
    decisionWas,
    setDaysAgo: decisionDays !== null && decisionWas !== null && decisionWas >= decisionDays ? decisionWas - decisionDays : null,
    copiedOn,
    decisionOn: decisionDays !== null ? addDaysToISO(copiedOn, decisionDays) : null,
    startedOn: easternDay(e.start_date),
    late: e.outside_normal_processing_time === true,
  };
}

/** Every letter in some answers, by receipt, newest first; those with no receipt anywhere are kept apart, unnamed. */
function lettersIn(values: readonly unknown[]): { receipt: string | null; letters: PastedLetter[] }[] {
  const by = new Map<string | null, Map<string, PastedLetter>>();
  const add = (receipt: string | null, l: PastedLetter) => {
    const key = receipt ? mask(receipt) : null;
    const kept = by.get(key) ?? new Map<string, PastedLetter>();
    const same = kept.get(`${l.on}|${l.title}`);
    if (!same || (same.appointmentOn === null && l.appointmentOn !== null)) kept.set(`${l.on}|${l.title}`, l);
    by.set(key, kept);
  };
  for (const value of values) {
    const body = caseBody(value);
    if (body === null) {
      for (const n of noticesInDocuments(scrubAccount(value))) add(null, { on: n.on, title: n.title, appointmentOn: null });
      continue;
    }
    const appointments = appointmentsIn(body);
    for (const { receipt, notice } of noticesIn(body)) {
      const at = appointments.find((x) => x.receipt === receipt && x.title === notice.title && x.noticeOn === notice.on);
      add(receipt, { on: notice.on, title: notice.title, appointmentOn: at?.on ?? null });
    }
  }
  return [...by].map(([receipt, kept]) => ({ receipt, letters: [...kept.values()].sort((a, b) => b.on.localeCompare(a.on)) }));
}

/**
 * Whether what a paste saves, to a case or to a shared timeline, carries the day USCIS last touched it, and so its silent
 * update. Off until the Privacy Policy's paste lines name that day; the reading on the page shows it either way.
 */
export const PASTE_SILENT_SAVE: boolean = false;

/** Read everything a paste and its files hold. An estimate counts from its file's day, else `copiedOn`. Never throws. */
export function readPaste(sources: readonly PasteSource[], copiedOn: string, silentSave: boolean = PASTE_SILENT_SAVE): PasteReading {
  const splits = sources.map((source): SplitSource => {
    if (source.problem || source.text.length > MAX_SOURCE) return { answers: [], rest: "" };
    const split = splitAnswers(source);
    return { ...split, answers: split.answers.map((a) => ({ ...a, value: withItsReceipt(a) })) };
  });
  const answers = splits.flatMap((s, i) => s.answers.map((a) => ({ ...a, on: sources[i]!.on ?? copiedOn })));
  const values = answers.map((a) => a.value);
  const shown = readSplit(splits, { times: true }).cases;
  const bodies = values.flatMap((v) => caseBody(v) ?? []);
  const full = readSplit(splits, { fullReceipts: true }).cases;

  const touched = new Map<string, { on: string; silent: boolean; at: number | null }>();
  for (const c of full) {
    if (!c.receiptNumber) continue;
    const stamps = bodies.flatMap((b) => caseStamp(b, c.receiptNumber!) ?? []);
    const stamp = stamps.reduce<string | undefined>((last, s) => (last && Date.parse(last) >= Date.parse(s) ? last : s), undefined);
    const on = easternDay(stamp);
    if (silentSave) c.movedOn = on;
    if (on) touched.set(mask(c.receiptNumber), { on, silent: movedPastUpdates(on, c.updates) !== null, at: momentOf(stamp) });
  }
  if (silentSave) for (const c of shown) c.movedOn = (c.receipt && touched.get(c.receipt)?.on) || null;

  // An estimate names no receipt. Its address or file name does, or the one case pasted with it, when both started the
  // same day; any other stands alone, never guessed onto a case.
  const only = full.filter((c) => c.receiptNumber);
  const estimated = answers.flatMap((a) => {
    const first = estimateOf(a, a.on);
    if (!first) return [];
    const receipt = a.receipt ?? (only.length === 1 && first.startedOn !== null && first.startedOn === only[0]!.receivedOn ? only[0]!.receiptNumber! : null);
    return [{ receipt, estimate: { ...first, receipt: receipt ? mask(receipt) : null } }];
  });
  const estimates = estimated.map((e) => e.estimate);
  const problems: PasteReading["problems"] = [];
  sources.forEach((source, i) => {
    const split = splits[i]!;
    const own = split.answers.map((a) => a.value);
    const read =
      readSplit([split]).kind !== "none" || officesFound(own).length > 0 || lettersIn(own).length > 0 || split.answers.some((a) => estimateIn(a.value) !== null);
    if (!read) problems.push({ name: source.name, problem: problemOf(source, split) });
    else if (split.answers.some((a) => a.cut)) problems.push({ name: source.name, problem: "cut" });
  });

  const found: PastedCase[] = [];
  /** The case a receipt's facts join, made on first sight. A fact with no receipt gets a case of its own. */
  const caseFor = (receipt: string | null, form: string | null): PastedCase => {
    let c = receipt ? found.find((x) => x.receipt === receipt) : undefined;
    if (!c) {
      c = { receipt, form: null, read: null, touched: (receipt && touched.get(receipt)) || null, office: null, estimate: null, requests: [], letters: [] };
      found.push(c);
    }
    c.form ??= form;
    return c;
  };
  for (const c of shown) {
    const its = caseFor(c.receipt, c.formLabel);
    // A documents list names a receipt and nothing else of the case: there's no read to show for it.
    if (c.updates.length > 0 || c.formLabel !== null || c.receivedOn !== null || c.status) its.read = c;
  }
  for (const o of officesFound(values)) caseFor(o.masked, o.form).office = o.office;
  // The newest answer for a receipt is the one pasted last.
  for (const e of estimates) {
    const c = caseFor(e.receipt, e.form);
    // The case says its own form; the estimate only guesses one from its steps.
    c.estimate = { ...e, form: c.form ?? e.form };
  }
  for (const r of bodies.flatMap((b) => evidenceIn(b))) {
    const its = caseFor(r.receipt ? mask(r.receipt) : null, null);
    if (!its.requests.some((x) => x.dueOn === r.dueOn && x.answered === r.answered)) its.requests.push({ dueOn: r.dueOn, answered: r.answered });
  }
  for (const l of lettersIn(values)) caseFor(l.receipt, null).letters = l.letters;

  const reads = withDetails(savesFound(full, values, PASTE_OFFICE_SAVE), {
    bodies,
    raw: values,
    today: copiedOn,
    estimates: estimated.flatMap(({ receipt, estimate: e }): EstimateFound[] => (receipt ? [{ receipt, on: e.copiedOn, days: e.decisionDays, stepDays: e.stepDays, step: e.nextStep }] : [])),
  });
  return { cases: shown, found, reads, problems };
}
