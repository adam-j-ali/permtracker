/**
 * The addresses on a person's own USCIS account the extension reads for each case the account itself lists, beyond
 * the ones the account page asks: the case's documents (each notice USCIS generated, by type and date), its receipt
 * details (the office holding it), and USCIS's own estimate for it (the days it gives and the step it says comes next).
 * One rule for the extension, which reads them, and the site, which reads what came back.
 *
 * A receipt is read here only when the account's own case service named it as one of its cases (`listedReceipts`),
 * never a number typed in or found anywhere else.
 */

const RECEIPT = /^[A-Z]{3}\d{10}$/;

/** The case service the account page reads its own cases from. */
const CASE_SERVICE = "/account/case-service/api/";

export const documentsPath = (receipt: string): string => `/account/case-service/api/cases/${receipt}/documents`;
export const officePath = (receipt: string): string => `/secure-messaging/api/case-service/receipt_info/${receipt}`;
export const estimatePath = (form: string, receipt: string): string => `${CASE_SERVICE}cases/${form}/processing_times/${receipt}`;

/** What a person's own account answers, one page each, for the account reader's links. The case first: it says the most. */
export const ACCOUNT_ANSWERS = [
  { kind: "case", label: "Case updates", holds: "Every update with the code, silent ones too, and your notices" },
  { kind: "office", label: "Office", holds: "Which USCIS office has your case" },
  { kind: "estimate", label: "Time left", holds: "USCIS's own estimate of the days to a decision" },
  { kind: "documents", label: "Letters", holds: "Each letter USCIS made for the case, by date" },
] as const;
export type AccountAnswer = (typeof ACCOUNT_ANSWERS)[number]["kind"];

/** The address one of those answers opens at, in the person's own browser, signed in as themselves. */
export function answerUrl(kind: AccountAnswer, receipt: string, form: string): string {
  const path = {
    case: `${CASE_SERVICE}cases/${receipt}`,
    office: officePath(receipt),
    estimate: estimatePath(form, receipt),
    documents: documentsPath(receipt),
  }[kind];
  return `https://my.uscis.gov${path}`;
}

const DOCUMENTS = /^\/account\/case-service\/api\/cases\/([A-Z]{3}\d{10})\/documents\/?$/;
const OFFICE = /^\/secure-messaging\/api\/case-service\/receipt_info\/([A-Z]{3}\d{10})\/?$/;
const ESTIMATE = /^\/account\/case-service\/api\/cases\/[A-Z0-9-]{3,10}\/processing_times\/([A-Z]{3}\d{10})\/?$/;
/** A form number as an address carries it ("I-485"). */
const FORM = /^[A-Z]{1,4}-\d{1,4}[A-Z]{0,2}$/;

const pathOf = (url: string): string => url.split(/[?#]/, 1)[0] ?? "";

/** What a read address is: a case's documents, its receipt details, USCIS's estimate for it, or none of them. */
export function addressKind(url: string): { kind: "documents" | "office" | "estimate"; receipt: string } | null {
  const path = pathOf(url);
  const d = DOCUMENTS.exec(path);
  if (d) return { kind: "documents", receipt: d[1]! };
  const o = OFFICE.exec(path);
  if (o) return { kind: "office", receipt: o[1]! };
  const e = ESTIMATE.exec(path);
  return e ? { kind: "estimate", receipt: e[1]! } : null;
}

/** A case the account's own case service names, with its form when the same answer says it. */
export interface ListedCase {
  receipt: string;
  form: string | null;
}

/** Which of the addresses past the page's own this build reads (extension/src/uscis/flags.ts). */
export interface PastPage {
  notices: boolean;
  estimates: boolean;
}

/** The addresses read for each case: its documents, its receipt details, then its estimate, which is asked by form. */
export function caseAddresses(cases: readonly ListedCase[], read: PastPage): string[] {
  return cases
    .filter((c) => RECEIPT.test(c.receipt))
    .flatMap((c) => [
      ...(read.notices ? [documentsPath(c.receipt), officePath(c.receipt)] : []),
      ...(read.estimates && c.form && FORM.test(c.form) ? [estimatePath(c.form, c.receipt)] : []),
    ]);
}

/** The most cases read past the page's own requests in one go: three requests each. */
export const MAX_LISTED = 8;

/**
 * The cases the account's own case service names, in what that service answered (already scrubbed): a receipt under a
 * case's receipt label, in an answer from the case service and from none of the addresses read past the page, with the
 * form that same case names. At most MAX_LISTED, in the order found.
 */
export function listedCases(items: readonly { url: string; body: unknown }[]): ListedCase[] {
  const found = new Map<string, string | null>();
  const visit = (v: unknown, depth: number): void => {
    if (depth > 12 || found.size >= MAX_LISTED || !v || typeof v !== "object") return;
    if (Array.isArray(v)) {
      for (const x of v.slice(0, 200)) visit(x, depth + 1);
      return;
    }
    const o = v as Record<string, unknown>;
    const form = [o.formType, o.form].find((f): f is string => typeof f === "string" && FORM.test(f)) ?? null;
    for (const [k, x] of Object.entries(o)) {
      if ((k === "receiptNumber" || k === "receipt_number") && typeof x === "string" && RECEIPT.test(x)) {
        if (found.has(x) ? form && !found.get(x) : found.size < MAX_LISTED) found.set(x, form);
      } else visit(x, depth + 1);
    }
  };
  for (const item of items) {
    if (pathOf(item.url).startsWith(CASE_SERVICE) && !addressKind(item.url)) visit(item.body, 0);
  }
  return [...found].map(([receipt, form]) => ({ receipt, form }));
}

/**
 * A documents answer names no receipt a scrub keeps (each file's name holds it, and file names never leave the
 * browser), and an estimate names none at all, so each goes on wrapped with the receipt its address names:
 * `{ receiptNumber, documents }`, `{ receiptNumber, processingTimes }`. Any other answer goes on as it came.
 */
export function withReceipt(url: string, answer: unknown): unknown {
  const a = addressKind(url);
  if (a?.kind === "documents") return { receiptNumber: a.receipt, documents: answer };
  return a?.kind === "estimate" ? { receiptNumber: a.receipt, processingTimes: answer } : answer;
}
