/**
 * "How long at this office for this form?", for the assistant: a place in the person's own words, and every source we
 * hold for it, each apart under its own name (people's reports, USCIS's posted time, our receipt sample). It counts
 * nothing: the figures are the stored ones the office's page, the form's page and a case's own card show. A source with
 * nothing there is named, and so is one that couldn't be read.
 */
import "server-only";

import { SITE_URL } from "@/lib/constants/site";
import { postNameFromSlug } from "@/lib/consular/postName";
import { postStatusOut } from "@/lib/consular/postStatus";
import { postsNamed } from "@/lib/consular/postNamed";
import { getOfficeFamilySummary, getOfficeSummary, getStepPlaces } from "@/lib/db/reportedSummary";
import { FAMILY_FORMS, placeStepsOf } from "@/lib/formSteps";
import { captureError } from "@/lib/sentry";
import { placeName, stepsAt, type PlaceRow, type StepAt } from "@/lib/stepPlaces";
import { ALL_FIELD_OFFICES, isCenter, officeCode, officeKey, officePlace, placeHref, sourceCodes, theOffice, USCIS_OFFICES, type UscisOffice } from "@/lib/uscisOffices";
import { ALL_CENTERS_CODE, centerHref } from "@/lib/serviceCenters";
import { formName, readStepTimes, readUscisProcessingTimes } from "./figureReads";
import type { ReadResult } from "./reads";

export interface PlaceAsk {
  place: string;
  form?: string | null;
  basis?: "employment" | "family" | null;
}

/** `post` is a consulate's page address. */
export type FoundPlace = { office: UscisOffice } | { post: string } | { choices: string[] } | null;

const consulateIn = (post: string) => `the consulate in ${postNameFromSlug(post)}`;

const plain = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** The office or consulate a person named: a code, or a name in full or in part. Several that fit, or a country's several consulates, come back as choices. */
export function findPlace(raw: string, form: string | null): FoundPlace {
  const typed = raw.slice(0, 80).trim();
  const consular = /\b(consulate|embassy)\b/i.test(typed);
  const uscis = /\b(uscis|field office|service center|asylum office)\b/i.test(typed);
  const words = plain(typed.replace(/\b(the|us|u\.s\.|uscis|consulate|embassy|general|field office|office|in|at)\b/gi, " "));
  if (!words) return null;
  const code = officeCode(officeKey(typed.toUpperCase()));
  const named = consular ? [] : USCIS_OFFICES.filter((o) => (code ? o.code === code : plain(officePlace(o)) === words || plain(o.name) === words));
  // An office's own name can be a consulate's too ("San Jose"): both are offered.
  const at = (form || uscis) && !consular ? null : postsNamed(typed, { consular: consular || named.length > 0 });
  if (at?.country && at.posts.length > 1 && !named.length) return { choices: at.posts.map(consulateIn) };
  const offices = named.length || consular || at ? named : USCIS_OFFICES.filter((o) => ` ${plain(officePlace(o))} `.includes(` ${words} `));
  const found = [...offices.map((office) => ({ office })), ...(at?.posts ?? []).map((post) => ({ post }))];
  if (found.length === 1) return found[0]!;
  if (found.length === 0) return null;
  return { choices: found.slice(0, 8).map((f) => ("office" in f ? theOffice(f.office) + (f.office.state ? ` (${f.office.state})` : "") : consulateIn(f.post))) };
}

const REPORTS = "People's own reports of their cases, counted once each. Self-reported.";

const stepOut = (s: StepAt) => ({ step: s.label, people: s.n, middleDays: s.median, nineInTenDays: s.p90, overDays: s.windowDays, ...(s.open ? { stillWaiting: s.open } : {}) });

/** One source's answer, or null when it has nothing for this place; a failed read is named by the caller. */
type Part = Record<string, unknown> | null;

export async function readTimesAtPlace(ask: PlaceAsk): Promise<ReadResult<Record<string, unknown>>> {
  const form = ask.form ? formName(ask.form) : null;
  if (ask.form && !form) return { ok: false, status: 400, code: "bad_request", message: "form must be a USCIS form, like I-485 or I-765." };
  const unreadable: string[] = [];
  const part = async <T>(name: string, read: () => Promise<T>): Promise<T | null> => {
    try {
      return await read();
    } catch (error) {
      captureError(error);
      unreadable.push(name);
      return null;
    }
  };
  const found = findPlace(ask.place, form);
  if (!found) {
    return { ok: false, status: 404, code: "not_found", message: "No USCIS office or consulate by that name.", url: `${SITE_URL}/i485-by-field-office` };
  }
  if ("choices" in found) {
    return { ok: false, status: 404, code: "not_found", message: "More than one place has that name.", choices: found.choices, url: `${SITE_URL}/i485-by-field-office` };
  }
  const basis = form && FAMILY_FORMS.has(form) ? "family" : (ask.basis ?? "employment");
  const office = "office" in found ? found.office : null;
  const kinds: { kind: PlaceRow["kind"]; code: string }[] = office
    ? sourceCodes(office.code).flatMap((code) => [{ kind: "office" as const, code }, ...(isCenter(office) ? [{ kind: "center" as const, code }] : [])])
    : [{ kind: "post", code: (found as { post: string }).post }];
  const page = office ? (centerHref(office.code) ?? placeHref(office.code)) : placeName("post", kinds[0]!.code).href;

  let asOf = "";
  const reported = await part<Part>("people's reports", async () => {
    const stored = await getStepPlaces();
    if (!stored) throw new Error("no stored figures by place");
    asOf = stored.today;
    const wanted = office && form ? new Set(placeStepsOf(form)) : null;
    const seen = new Set<string>();
    const steps = kinds
      .flatMap((k) => stepsAt(stored, k, basis))
      // Two groups of petitions can time the same step under one label: it's said once.
      .filter((s) => (!wanted || wanted.has(s.id)) && !seen.has(s.label) && seen.add(s.label));
    if (steps.length === 0) return null;
    return {
      source: REPORTS,
      asOf: stored.today,
      cases: office ? `${basis}-based` : "every visa category together",
      timed: steps.filter((s) => s.median !== null).map(stepOut),
      tooFewToTime: steps.filter((s) => s.median === null).map((s) => ({ step: s.label, people: s.n })),
    };
  });

  /** The first of the office's codes a source answers for; its own refusal means it holds nothing there. */
  const first = async (read: (code: string) => Promise<ReadResult<Record<string, unknown>>>) => {
    for (const code of office ? sourceCodes(office.code) : []) {
      const r = await read(code);
      if (r.ok) return r;
      if (r.status !== 404) throw new Error(r.message);
    }
    return null;
  };
  const posted = await part<Part>("USCIS's posted times", async () => {
    const own = await first((code) => readUscisProcessingTimes({ form, office: code }));
    // USCIS posts some kinds, the employment-based I-485 among them, once for every field office together, and its service
    // centers' times once for all of them. The National Benefits Center has its own.
    const together = office && isCenter(office) ? { code: ALL_CENTERS_CODE, at: "every service center together" } : { code: ALL_FIELD_OFFICES, at: "every field office together" };
    const all = office && form && !(isCenter(office) && own) ? await readUscisProcessingTimes({ form, office: together.code }) : null;
    if (all && !all.ok && all.status !== 404) throw new Error(all.message);
    const from = own ?? (all?.ok ? all : null);
    if (!from) return null;
    type Time = { form: string; label: string; months: number | null; asPrinted: string | null; inquiryFrom: string | null };
    const said = (r: { data: Record<string, unknown> } | null, at: string) =>
      ((r?.data.times ?? []) as Time[]).map((t) => ({ form: t.form, for: t.label, at, months: t.months, asPrinted: t.asPrinted, inquiryFrom: t.inquiryFrom }));
    return { source: from.meta.source, asOf: from.meta.asOf, page: from.meta.url, times: [...said(own, "this office alone"), ...said(all?.ok ? all : null, together.at)] };
  });
  const sample = await part<Part>("our receipt sample", async () => {
    const r = await first((code) => readStepTimes({ form, office: code }));
    if (!r) return null;
    const steps = r.data.steps as { form: string; fromLabel: string; toLabel: string; entered: number; reached: number; medianDays: number | null }[];
    return {
      source: r.meta.source,
      asOf: r.meta.asOf,
      note: r.data.note,
      steps: steps.map((s) => ({ form: s.form, step: `${s.fromLabel} to ${s.toLabel}`, receipts: s.entered, reached: s.reached, middleDays: s.medianDays })),
    };
  });

  const interviews = office && (!form || form === "I-485") ? await part("reports of interviews", () => (basis === "family" ? getOfficeFamilySummary : getOfficeSummary)(office.code)) : null;
  const went = interviews?.interviews;

  const parts = { reported, uscisPosted: posted, receiptSample: sample };
  if (!reported && !posted && !sample && unreadable.length) throw new Error(`times at a place: nothing could be read (${unreadable.join(", ")})`);
  const name = office ? theOffice(office) : consulateIn((found as { post: string }).post);
  // A consulate holding no interviews says so first; its reports stay as history.
  const status = office ? null : postStatusOut((found as { post: string }).post);
  return {
    ok: true,
    data: {
      place: name,
      ...(status ? { status } : {}),
      form,
      ...parts,
      ...(went ? { greenCardInterviews: { source: REPORTS, over: `${basis}-based green cards approved in the last 12 months`, people: went.answered, withoutInterview: went.waived } } : {}),
      nothingFrom: [
        ...(!reported && !unreadable.includes("people's reports") ? ["people's reports"] : []),
        ...(office && !posted && !unreadable.includes("USCIS's posted times") ? ["USCIS's posted times"] : []),
        ...(office && !sample && !unreadable.includes("our receipt sample") ? ["our receipt sample"] : []),
      ],
      unreadable,
    },
    meta: { source: "PERM Tracker, each figure under its own source", asOf: asOf || String(posted?.asOf ?? sample?.asOf ?? ""), url: `${SITE_URL}${page ?? "/i485-by-field-office"}` },
  };
}
