/**
 * Which request answers what was typed (route.ts decides the kind), and the answer as a View. Written against an
 * injected `fetch` and storage, so it's tested without Chrome.
 *
 * - a DOL case: GET /api/extension/case, the record the API's /v1/cases holds;
 * - a receipt block: GET /api/extension/block, the block page's figures;
 * - a receipt: read from the number itself, plus its block's figures; signed in (and once its switch is on,
 *   typedReceipt.ts), its own last status too, from POST /api/extension/receipt, which the site charges against the
 *   account's daily share; otherwise that status is on the receipt page;
 * - an employer: GET /v1/lookup/employer, the job-posting panel's lookup, cached for six hours (lookup.ts);
 * - a bulletin line: GET /api/extension/bulletin;
 * - an immigration court, named with those words: GET /api/extension/court;
 * - an office, a form, a consulate, a job's wage or a premium clock, by name: GET /api/extension/figures.
 */
import {
  blockView,
  bulletinView,
  caseView,
  courtView,
  figuresView,
  parseBlock,
  parseBulletin,
  parseCase,
  parseCourt,
  parseFigures,
  parseTypedReceipt,
  receiptView,
  typedReceiptView,
  type View,
} from "./answers";
import { getJson, postJson, type Fetch } from "./client";
import type { Block } from "./blocks";
import { createLookup, type SessionStore } from "./lookup";
import { panelFor, type PanelModel } from "./model";
import type { Routed } from "./route";
import { TYPED_RECEIPT_STATUS_ENABLED } from "./typedReceipt";

/** `signedOut`: the site called this browser's token signed out, so the popup forgets it. */
/** `blocks`: the site's own display for this answer (blocks.ts), drawn in place of `view` when it sent one. */
export type Answer = { ok: true; view: View; blocks?: Block[] | null; signedOut?: true } | { ok: false; message: string };

/** The job-posting panel's model as a popup card. */
export function fromPanel(m: PanelModel): View {
  return {
    kicker: "Employer",
    title: m.title,
    ...(m.notice ? { notice: { text: m.notice, tone: m.tone } } : {}),
    rows: m.rows,
    links: m.link ? [m.link] : [],
    ...(m.footer ? { asOf: m.footer } : {}),
  };
}

export function createLookups(deps: {
  fetch: Fetch;
  store: SessionStore;
  version: string;
  /** This browser's sign-in token, read when a receipt is asked about; null when signed out. */
  token?: () => string | null;
  /** Whether a signed-in browser asks for a typed receipt's status (typedReceipt.ts); tests turn it on. */
  typedStatus?: boolean;
}) {
  const opts = { version: deps.version };
  const employer = createLookup({ fetch: deps.fetch, store: deps.store, version: deps.version });
  const typedOn = deps.typedStatus ?? TYPED_RECEIPT_STATUS_ENABLED;

  async function block(b: string) {
    return getJson(deps.fetch, `/api/extension/block?${new URLSearchParams({ block: b })}`, parseBlock, opts);
  }

  async function receipt(routed: Extract<Routed, { kind: "receipt" }>): Promise<Answer> {
    const token = typedOn ? (deps.token?.() ?? null) : null;
    const [b, typed] = await Promise.all([
      routed.block ? block(routed.block) : Promise.resolve(null),
      token
        ? postJson(deps.fetch, "/api/extension/receipt", { receipt: routed.receipt }, parseTypedReceipt, { version: deps.version, token })
        : Promise.resolve(null),
    ]);
    // The block's figures are extra: a block the sample hasn't reached still gets the receipt's own reading.
    const blk = b && b.ok ? { data: b.data, meta: b.meta } : null;
    if (!typed) return { ok: true, view: receiptView(routed.decoded, blk, { signIn: typedOn }) };
    if (typed.ok) return { ok: true, view: typedReceiptView(routed.decoded, typed.data, blk), blocks: typed.view ?? null };
    if (typed.status === 401) {
      return {
        ok: true,
        view: receiptView(routed.decoded, blk, { notice: "This browser was signed out. Sign in again to see this number's status here." }),
        signedOut: true,
      };
    }
    // Refused or unreachable: the receipt's own reading, with the refusal's words.
    return { ok: true, view: receiptView(routed.decoded, blk, { notice: typed.message }) };
  }

  async function ask(routed: Routed): Promise<Answer> {
    switch (routed.kind) {
      case "empty":
        return { ok: false, message: "Type a case number, a receipt or an employer's name." };
      case "invalid":
        return { ok: false, message: routed.message };
      case "case": {
        const r = await getJson(deps.fetch, `/api/extension/case?${new URLSearchParams({ number: routed.number })}`, parseCase, opts);
        return r.ok ? { ok: true, view: caseView(r.data, r.meta), blocks: r.view ?? null } : { ok: false, message: r.message };
      }
      case "block": {
        const r = await block(routed.block);
        return r.ok ? { ok: true, view: blockView(r.data, r.meta), blocks: r.view ?? null } : { ok: false, message: r.message };
      }
      case "receipt":
        return receipt(routed);
      case "court": {
        const r = await getJson(deps.fetch, `/api/extension/court?${new URLSearchParams({ name: routed.name })}`, parseCourt, opts);
        return r.ok ? { ok: true, view: courtView(r.data, r.meta), blocks: r.view ?? null } : { ok: false, message: r.message };
      }
      case "figures": {
        const r = await getJson(deps.fetch, `/api/extension/figures?${new URLSearchParams({ kind: routed.about, q: routed.words })}`, parseFigures, opts);
        return r.ok ? { ok: true, view: figuresView(r.data, r.meta), blocks: r.view ?? null } : { ok: false, message: r.message };
      }
      case "employer": {
        const r = await employer(routed.name);
        return r.ok ? { ok: true, view: fromPanel(panelFor({ kind: "answer", answer: r.answer })), blocks: r.view ?? null } : { ok: false, message: r.message };
      }
    }
  }

  async function bulletin(category: string, country: string): Promise<Answer> {
    const r = await getJson(deps.fetch, `/api/extension/bulletin?${new URLSearchParams({ category, country })}`, parseBulletin, opts);
    return r.ok ? { ok: true, view: bulletinView(r.data, r.meta), blocks: r.view ?? null } : { ok: false, message: r.message };
  }

  return { ask, bulletin };
}
