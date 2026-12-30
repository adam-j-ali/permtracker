/**
 * "Which USCIS form do I need", one question at a time: /v1/lookup/form and look_up what=uscis_form. The questions,
 * the results and their words are the page's (src/lib/formChooser.ts), the fees src/lib/formInfo.ts. A caller walks
 * it a step at a time, so nothing about a person is sent or kept.
 */
import { SITE_URL } from "@/lib/constants/site";
import { CHOOSER_LIMITS, CHOOSER_READ, START, attorneyNote, questionById, resultById, type ResultLink } from "@/lib/formChooser";
import { FORM_INFO } from "@/lib/formInfo";

import type { ReadResult } from "./reads";

export const STEP_MAX = 40;

export function cleanFormStep(raw: string | null): { ok: true; value: string } | { ok: false; message: string } {
  const step = (raw ?? "").trim().toLowerCase() || START;
  if (step.length > STEP_MAX || (!questionById.has(step) && !resultById.has(step))) {
    return { ok: false, message: `Send step: ${START} to start, or a step from the options of an answer.` };
  }
  return { ok: true, value: step };
}

const full = ({ href, label }: ResultLink) => ({ label, url: new URL(href, SITE_URL).href });

export async function readUscisForm(step: string): Promise<ReadResult<Record<string, unknown>>> {
  const parsed = cleanFormStep(step);
  if (!parsed.ok) return { ok: false, status: 400, code: "bad_request", message: parsed.message };
  const question = questionById.get(parsed.value);
  const r = resultById.get(parsed.value);
  return {
    ok: true,
    data: {
      step: parsed.value,
      question: question?.ask ?? null,
      options: question?.options.map((o) => ({ label: o.label, step: o.to })) ?? [],
      result: r
        ? {
            title: r.title,
            what: r.what,
            who: r.who ?? null,
            forms: r.forms.map((form) => {
              const info = FORM_INFO[form];
              return { form, fee: info ? info.fee : [], url: info ? new URL(info.href, SITE_URL).href : null };
            }),
            warning: r.warning ?? null,
            notes: r.notes ?? [],
            attorney: r.attorney ? attorneyNote(r.attorney) : null,
            links: (r.links ?? []).map(full),
            sources: r.source.map(full),
          }
        : null,
      limits: CHOOSER_LIMITS,
      read: CHOOSER_READ,
    },
    meta: { source: "USCIS's page or instructions for each form, and its fee schedule", asOf: CHOOSER_READ, url: `${SITE_URL}/tools/which-uscis-form` },
  };
}
