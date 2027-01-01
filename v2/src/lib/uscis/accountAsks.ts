/**
 * The first thing a person asks of a case they pasted: does USCIS want something from me? Worked out from what the
 * account holds, the surest source first: a decision in USCIS's own status words, a request it lists as unanswered, a
 * request's code with no answer after it, the next appointment, then the newest code's own advice. Never a guess about
 * the outcome, and "nothing" only ever means nothing in what was pasted.
 */
import { longDate } from "@convex/lib/months";
import { accountCode, ACCOUNT_CODE_STEP } from "./accountCodes";
import type { PastedCase } from "./pastedInput";
import { USCIS_STATUS_GROUPS, uscisStatusTitle, whatToDo } from "./statusGroups";

export type AskKind = "evidence" | "appointment" | "approved" | "denied" | "watch" | "nothing";

export interface UscisAsk {
  kind: AskKind;
  headline: string;
  line: string;
}

const stepOf = (code: string | null) => (code ? ACCOUNT_CODE_STEP[code] : undefined);
const wordsOf = (code: string | null) => accountCode(code)?.government ?? "";
/** A code whose government wording says USCIS wrote to ask, or to warn that it means to deny. */
const asksFor = (code: string | null): boolean => stepOf(code) === "evidence" || wordsOf(code).includes("INTENT TO DENY");

const DECIDED: Readonly<Record<string, Pick<UscisAsk, "kind" | "headline">>> = {
  approved: { kind: "approved", headline: "The case is approved" },
  denied: { kind: "denied", headline: "The case was denied: read the letter" },
  revoked: { kind: "denied", headline: "Read the letter USCIS sent" },
  rejected: { kind: "denied", headline: "USCIS sent the filing back: read the letter" },
  decided: { kind: "denied", headline: "The case is decided: read the letter" },
};

const byStatus = (status: string | null | undefined): UscisAsk | null => {
  const title = uscisStatusTitle(status);
  const group = title ? USCIS_STATUS_GROUPS.find((g) => g.titles.includes(title)) : undefined;
  const said = group && DECIDED[group.key];
  return title && said ? { ...said, line: whatToDo(title) ?? group.next } : null;
};

const EVIDENCE = { kind: "evidence", headline: "Send the evidence USCIS asked for" } as const;

function openRequest(c: PastedCase, today: string): UscisAsk | null {
  const open = c.requests.filter((r) => !r.answered);
  if (open.length > 0) {
    // The day still ahead comes first, then one that has passed, and a request with no day never hides one with a day.
    const days = open.flatMap((r) => (r.dueOn ? [r.dueOn] : [])).sort();
    const due = days.find((d) => d >= today) ?? days[0];
    const day = due ? `The account gives ${longDate(due)} for it${due < today ? ", which has passed" : ""}. ` : "";
    return { ...EVIDENCE, line: `${day}Go by the date on the letter itself.` };
  }
  // The account's own list is surer than a code: every request on it is answered.
  if (c.requests.length > 0) return null;
  const updates = [...(c.read?.updates ?? [])].sort((a, b) => a.on.localeCompare(b.on));
  const asked = updates.findLast((u) => asksFor(u.code));
  if (!asked || updates.some((u) => stepOf(u.code) === "evidence-answered" && u.on >= asked.on)) return null;
  return { ...EVIDENCE, headline: "Look for a letter that needs an answer", line: accountCode(asked.code)?.todo ?? "The letter names what to send and the deadline." };
}

/** What USCIS wants from the person on one pasted case; null when the paste says too little to answer. */
export function uscisAsks(c: PastedCase, today: string): UscisAsk | null {
  const decided = byStatus(c.read?.status);
  if (decided) return decided;
  const request = openRequest(c, today);
  if (request) return request;
  const next = c.letters.flatMap((l) => (l.appointmentOn && l.appointmentOn >= today ? [l.appointmentOn] : [])).sort()[0];
  if (next) return { kind: "appointment", headline: `Go to your appointment on ${longDate(next)}`, line: "The letter gives the time, the place and what to bring." };
  const newest = [...(c.read?.updates ?? [])].sort((a, b) => a.on.localeCompare(b.on)).at(-1)?.code ?? null;
  // A request's code gets here only once the account shows it answered, so its advice is over.
  const todo = asksFor(newest) ? undefined : accountCode(newest)?.todo;
  if (stepOf(newest) === "approved") return { ...DECIDED.approved!, line: todo ?? "The approval notice comes in the mail and in your account." };
  if (/\bDENIAL\b|\bDENIED\b/.test(wordsOf(newest))) return { ...DECIDED.denied!, line: todo ?? "The letter says whether you can appeal or ask USCIS to look again, and by when." };
  if (todo) return { kind: "watch", headline: "Watch your mail and your account", line: todo };
  if (!c.read && c.requests.length === 0 && c.letters.length === 0) return null;
  return { kind: "nothing", headline: "Nothing right now", line: "Nothing you pasted asks you for anything." };
}

/** The day a case was filed: the day the account says USCIS received it, else the day of its receipt notice. */
export const filedDay = (c: PastedCase): string | null =>
  c.read?.receivedOn ?? c.read?.updates.filter((u) => stepOf(u.code) === "received").map((u) => u.on).sort()[0] ?? null;

const OVER: ReadonlySet<AskKind> = new Set(["approved", "denied"]);

/**
 * Which case rests on which, each pair a person can hold at once in one plain sentence: the petition has to be approved
 * before the I-485 behind it, USCIS decides an H-4 spouse's I-765 after the I-539 it came with (src/lib/uscisWaits.ts
 * quotes it), an I-751 is decided before or with the N-400 (USCIS Policy Manual, Volume 12, Part G, Chapter 5), and a
 * green card does what a work permit and a travel document do.
 */
const LINKS: readonly { on: string; waits: string; line: string }[] = [
  { on: "I-140", waits: "I-485", line: "Your I-485 rests on your I-140: USCIS can't approve the I-485 first." },
  { on: "I-130", waits: "I-485", line: "Your I-485 rests on your I-130: USCIS can't approve the I-485 first." },
  { on: "I-485", waits: "I-765", line: "If your I-765 is based on your I-485 and the I-485 is approved first, you won't need the work permit: a green card lets you work." },
  { on: "I-485", waits: "I-131", line: "If your I-131 is based on your I-485 and the I-485 is approved first, you won't need the travel document: a green card lets you travel." },
  { on: "I-751", waits: "N-400", line: "USCIS decides your I-751 before your N-400, or at the same time." },
  { on: "I-539", waits: "I-765", line: "If your I-765 is an H-4 spouse's and was filed with your I-539, USCIS decides the I-539 first." },
];

/** The pairs among several pasted cases where both are there and both are still open. */
export function linkedLines(cases: readonly PastedCase[], today: string): string[] {
  const open = new Set(cases.filter((c) => !OVER.has(uscisAsks(c, today)?.kind ?? "nothing")).map((c) => c.form));
  return LINKS.filter((l) => open.has(l.on) && open.has(l.waits)).map((l) => l.line);
}
