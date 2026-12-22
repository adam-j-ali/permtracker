/**
 * The addresses on a person's own USCIS account the extension reads for each case the account itself lists, beyond
 * the ones the account page asks: the case's documents (each notice USCIS generated, by type and date) and its receipt
 * details (the office holding it). One rule for the extension, which reads them, and the site, which reads what came
 * back. The extension never reads the account's processing-time address; a person may open it themselves and paste
 * what it shows (`ACCOUNT_ANSWERS`).
 *
 * A receipt is read here only when the account's own case service named it as one of its cases (`listedReceipts`),
 * never a number typed in or found anywhere else.
 */

const RECEIPT = /^[A-Z]{3}\d{10}$/;

/** The case service the account page reads its own cases from. */
const CASE_SERVICE = "/account/case-service/api/";

export const documentsPath = (receipt: string): string => `/account/case-service/api/cases/${receipt}/documents`;
export const officePath = (receipt: string): string => `/secure-messaging/api/case-service/receipt_info/${receipt}`;

/** What a person's own account answers, one page each, for the account reader's links. The case first: it says the most. */
export const ACCOUNT_ANSWERS = [
  { kind: "case", label: "Case updates", holds: "Every update with its code, silent ones too, and your notices" },
  { kind: "office", label: "Office", holds: "Which USCIS office has your case" },
  { kind: "estimate", label: "Time left", holds: "USCIS's own estimate of the days to a decision" },
  { kind: "documents", label: "Letters", holds: "Each letter USCIS made for it, by date" },
] as const;
export type AccountAnswer = (typeof ACCOUNT_ANSWERS)[number]["kind"];

/** The address one of those answers opens at, in the person's own browser, signed in as themselves. */
export function answerUrl(kind: AccountAnswer, receipt: string, form: string): string {
  const path = {
    case: `${CASE_SERVICE}cases/${receipt}`,
    office: officePath(receipt),
    estimate: `${CASE_SERVICE}cases/${form}/processing_times/${receipt}`,
    documents: documentsPath(receipt),
  }[kind];
  return `https://my.uscis.gov${path}`;
}

const DOCUMENTS = /^\/account\/case-service\/api\/cases\/([A-Z]{3}\d{10})\/documents\/?$/;
const OFFICE = /^\/secure-messaging\/api\/case-service\/receipt_info\/([A-Z]{3}\d{10})\/?$/;

const pathOf = (url: string): string => url.split(/[?#]/, 1)[0] ?? "";

/** What a read address is: a case's documents, its receipt details, or neither. */
export function addressKind(url: string): { kind: "documents" | "office"; receipt: string } | null {
  const path = pathOf(url);
  const d = DOCUMENTS.exec(path);
  if (d) return { kind: "documents", receipt: d[1]! };
  const o = OFFICE.exec(path);
  return o ? { kind: "office", receipt: o[1]! } : null;
}

/** The two addresses read for each receipt, documents first. */
export function caseAddresses(receipts: readonly string[]): string[] {
  return receipts.filter((r) => RECEIPT.test(r)).flatMap((r) => [documentsPath(r), officePath(r)]);
}

/** The most receipts read past the page's own requests in one go: two requests each. */
export const MAX_LISTED = 8;

/**
 * The receipts the account's own case service names as its cases, in what that service answered (already scrubbed):
 * a receipt under a case's receipt label, in an answer from the case service and from none of the addresses read past
 * the page. At most MAX_LISTED, in the order found.
 */
export function listedReceipts(items: readonly { url: string; body: unknown }[]): string[] {
  const found = new Set<string>();
  const visit = (v: unknown, depth: number): void => {
    if (depth > 12 || found.size >= MAX_LISTED || !v || typeof v !== "object") return;
    if (Array.isArray(v)) {
      for (const x of v.slice(0, 200)) visit(x, depth + 1);
      return;
    }
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      if ((k === "receiptNumber" || k === "receipt_number") && typeof x === "string" && RECEIPT.test(x)) {
        if (found.size < MAX_LISTED) found.add(x);
      } else visit(x, depth + 1);
    }
  };
  for (const item of items) {
    if (pathOf(item.url).startsWith(CASE_SERVICE) && !addressKind(item.url)) visit(item.body, 0);
  }
  return [...found];
}

/**
 * A documents answer names no receipt a scrub keeps (each file's name holds it, and file names never leave the
 * browser), so it goes on wrapped with the receipt its address names: `{ receiptNumber, documents }`. Any other answer
 * goes on as it came.
 */
export function withReceipt(url: string, answer: unknown): unknown {
  const a = addressKind(url);
  return a?.kind === "documents" ? { receiptNumber: a.receipt, documents: answer } : answer;
}
