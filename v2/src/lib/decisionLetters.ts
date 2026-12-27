/**
 * How many of a form's cases USCIS decided by the three letters on the receipt ('uscis_decision_letters',
 * scripts/ingest_uscis_sample.py write_decision_letters), from the same stored changes as the site's daily counts, with
 * each set's share asked for evidence ('uscis_sample_rfe' `letters`, scripts/lib_rfe_share.py). One function for the
 * pages, the API and the assistant.
 *
 * It's a count, never a ranking of offices: the letters say where a case was sent, IOE names no office at all, and each
 * set holds its own kinds of the form. So the rows go by how many were decided, and a small set gets its count alone.
 */
import { formatInt, formatShareOf } from "@convex/lib/format";
import { longDate } from "@convex/lib/months";
import { IOE_SYSTEM } from "@convex/lib/receiptWords";
import { marginWords, sampleShare, type SampleShare } from "@/lib/floors";
import { rfeMargin, WAIT_MARGIN_MAX, type LetterRfe, type SampleRfeDoc } from "@/lib/rfeSample";
import { RECEIPT_PREFIXES } from "@/lib/uscis/receipt";

export interface DecisionLettersDoc {
  /** The first and last day counted, `to` the newest our checks have finished with. */
  from: string;
  to: string;
  /** [letters, approved, denied], the most decided first; "" is every form together. */
  forms: Record<string, [string, number, number][]>;
}

export interface LettersRow {
  letters: string;
  /** What the letters name, in the site's own words. */
  name: string;
  approved: number;
  denied: number;
  decided: number;
  /** The approved share of decisions; its words when there are too few, null over every form together. */
  share: SampleShare | null;
  /** Of the cases first read while open, how many showed a request for evidence; null where the rule gives no share. */
  evidence: (LetterRfe & { margin: number }) | null;
}

export interface DecisionLetters {
  form: string | null;
  from: string;
  to: string;
  rows: LettersRow[];
}

export const DECISION_LETTERS_ID = "by-receipt-letters";

const nameOf = (letters: string) => (letters === "IOE" ? IOE_SYSTEM : (RECEIPT_PREFIXES[letters]?.name ?? "Not on USCIS's list of receipt letters"));

/** One form's rows (null for every form); null when it has too few decisions, or all of them carry the same letters. */
export function decisionLetters(doc: DecisionLettersDoc | null, rfe: SampleRfeDoc | null, form: string | null): DecisionLetters | null {
  const held = doc?.forms[form ?? ""];
  if (!doc || !held || held.length < 2) return null;
  return {
    form,
    from: doc.from,
    to: doc.to,
    rows: held.map(([letters, approved, denied]) => {
      const decided = approved + denied;
      const asked = form ? rfe?.letters?.[form]?.[letters] : undefined;
      const margin = asked ? rfeMargin(asked) : 0;
      return {
        letters,
        name: nameOf(letters),
        approved,
        denied,
        decided,
        // Over every form the share would only say which forms the letters carry.
        share: form ? sampleShare(approved, decided, "decisions") : null,
        evidence: asked && margin <= asked.share * WAIT_MARGIN_MAX ? { ...asked, margin } : null,
      };
    }),
  };
}

/** "From December 1, 2026 to December 19, 2026, ..." with the one thing a reader could get wrong. */
export function lettersIntro(got: DecisionLetters): string {
  const total = got.rows.reduce((n, r) => n + r.decided, 0);
  return `From ${longDate(got.from) ?? got.from} to ${longDate(got.to) ?? got.to}, we saw USCIS decide ${formatInt(total)} ${got.form ? `${got.form}s` : "cases"}. The letters show where the receipt number came from, and they don't tell you which office has the case now.`;
}

/** A row under its name: the approved share with its margin, then the evidence share. */
export function lettersLine(row: LettersRow): string {
  const { share, evidence } = row;
  const said = [`${formatInt(row.approved)} approved, ${formatInt(row.denied)} denied.`];
  if (share) said.push(share.shown ? `${formatShareOf(row.approved, row.decided)} approved, ${marginWords(share.margin)}.` : share.words);
  if (evidence) said.push(`${formatShareOf(evidence.asked, evidence.cases)} of the open cases we've followed were asked for evidence, ${marginWords(evidence.margin)}.`);
  return said.join(" ");
}

/** What the counts can't say, under every table of them. */
export const LETTERS_CAUTION =
  `IOE is ${IOE_SYSTEM} and names no office. We don't check the same part of every set of letters, so a longer bar isn't a busier office. Each set also holds its own kinds of case, so a different share doesn't mean one office is stricter than another.`;
