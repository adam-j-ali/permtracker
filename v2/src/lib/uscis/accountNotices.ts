/**
 * A case's notices from the person's own USCIS account, as its road and timeline show them: on the step each notice's
 * form belongs to, in USCIS's own words, labelled as from their account. The site reads them from what the extension
 * handed on (src/lib/extension/uscisRequest.ts `noticesIn`), Convex keeps them (convex/uscisAccountReads.ts) and
 * `noticesMine` gives them back by case. Light on purpose: every page that draws a road loads it.
 */

export interface AccountNotice {
  /** The Eastern day USCIS dated it. */
  on: string;
  /** Its title in USCIS's own words: "Appointment Scheduled", "Account Acceptance Notice". */
  title: string;
  /** The form it's about: its own when it names one ("I-765 C09 Standalone Approval"), else its receipt's. */
  form: string | null;
}

/** The forms whose notices sit on each step of a case's road. */
const STEP_FORMS = {
  i130: ["I-130"],
  i140: ["I-140", "I-360", "I-526", "I-526E"],
  i485: ["I-485", "I-485J", "I-765", "I-131"],
  asylum: ["I-589"],
} as const satisfies Record<string, readonly string[]>;
export type NoticeStep = keyof typeof STEP_FORMS;

/** The road step a notice belongs on, by its form; null for a form no step records. */
export function noticeStep(form: string | null): NoticeStep | null {
  if (!form) return null;
  const f = form.toUpperCase();
  return (Object.keys(STEP_FORMS) as NoticeStep[]).find((k) => (STEP_FORMS[k] as readonly string[]).includes(f)) ?? null;
}

/** How a notice reads on a road or a timeline: USCIS's own title, and whose account it came from. */
export const noticeLabel = (n: Pick<AccountNotice, "title">, client = false): string =>
  `${n.title} (from ${client ? "the client's" : "your"} USCIS account)`;

/** `noticesMine`'s answer by case id. Anything not in its shape is left out. */
export function noticesByCase(rows: unknown): ReadonlyMap<string, AccountNotice[]> {
  const out = new Map<string, AccountNotice[]>();
  if (!Array.isArray(rows)) return out;
  for (const r of rows as { caseId?: unknown; notices?: unknown }[]) {
    if (r && typeof r.caseId === "string" && Array.isArray(r.notices)) out.set(r.caseId, r.notices as AccountNotice[]);
  }
  return out;
}

/**
 * A case with its account notices beside it (`accountNotices`), for its road and timeline; the case itself without any.
 * `client` marks a case someone manages for another person, so the account is named as the client's.
 */
export function withAccountNotices<T extends object>(c: T, byCase: ReadonlyMap<string, AccountNotice[]>, client = false): T {
  const notices = byCase.get(String((c as { _id?: unknown })._id));
  return notices && notices.length > 0 ? { ...c, accountNotices: notices, ...(client ? { accountNoticesOfClient: true } : {}) } : c;
}
