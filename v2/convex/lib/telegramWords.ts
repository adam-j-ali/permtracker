/**
 * What a Telegram alert says (convex/telegramAlerts.ts): the alert email's own opening lines
 * (convex/lib/alertChangeWords.ts, and `blockNews` for a block), the one way out, and a button to the page.
 *
 * A message names only what its chat follows: the case, the receipt, the block or the bulletin line the person asked
 * for, and for a wage request it follows, the PERM case that may follow it (`matchMessage`, the match email's words).
 * Never an email address, and never any other receipt or case. Plain text (no parse mode), so nothing in a status can
 * turn into markup.
 */
import { IOE_NUMBERS } from "./receiptWords";
import { blockNews, blockUrl, type BlockNewsSnapshot } from "../blockAlerts";
import { approvalDaysLine } from "./blockApprovals";
import { easternDay } from "./time";
import { bulletinChangeLines, caseChangeLines, receiptChangeLines, receiptChangeSentence } from "./alertChangeWords";
import { lineName, linePath } from "./bulletinLineNames";
import { SITE_URL } from "./links";
import type { CountryKey } from "./perm/calculators/priorityDate";
import { asksForAnswer, groupTone, isFinalStatus, receiptPageUrl } from "./uscisWatch";
import type { TelegramTarget } from "./telegramKinds";
import type { ChatFollow, ListAsk } from "./telegramList";
import { FOLLOWS_PER_CHAT } from "./alertBudgets";
import { formMonthPage, formMonthWords, isMonthForm, MONTH_FORMS, monthTarget } from "./monthAlerts";
import { isProgramApproval, programNoun, programOf } from "../../src/lib/flagCaseNumber";
import { reviewUrlWithRating } from "../../src/lib/constants/externalLinks";
import { CASE_LIFETIME, decisionEnds } from "./caseWatchRules";
import { nextStepsFor, receiptNextSteps, type NextSteps } from "./alertNextSteps";
import { congratsLine, isReceiptApproval, noteProgram, receiptGoodNews } from "./congratsNote";
import { matchCaseUrl, matchCaveat, matchFacts, matchLead, matchTitle, type MatchTold } from "./matchWords";
import { onceActed, stepAfter, stepOf } from "../../src/lib/stepAfter";
import { type DolQueue, isDolQueue, queueLabel } from "./mailKinds";
import { QUEUE_PAGE_URL, queueReachedLines, type QueueReached, type QueueSource } from "./queueReachedWords";
import { formatMonth } from "../../src/lib/dolFormat";

/** Telegram's limit for one message's text. */
export const TEXT_MAX = 4096;

export interface TelegramMessage {
  text: string;
  /** The page the message's one button opens. */
  url: string;
  button: string;
  /** A decision's five rating buttons, for this kind of alert (`rate:<1-5>:<kind>`), above the rest. */
  rating?: RatedKind;
  /** An alert made of figures (a block's news, a queue's month): each is underlined, beside any "Now:" line. */
  figures?: true;
  /** The review form, as a button after the rating buttons: good news only. */
  review?: string;
}

/** The alerts a decision's rating is asked for. */
export const RATED_KINDS = ["case", "receipt"] as const;
export type RatedKind = (typeof RATED_KINDS)[number];

/** A rating button's data, as Telegram hands it back with a tap (at most 64 bytes). */
export const ratingData = (score: number, kind: RatedKind) => `rate:${score}:${kind}`;

/** A tap's data read back: a score from 1 to 5 and a kind rated, or null for anything else. */
export function readRatingData(data: unknown): { score: number; kind: RatedKind } | null {
  if (typeof data !== "string" || data.length > 64) return null;
  const m = /^rate:([1-5]):([a-z]+)$/.exec(data);
  const kind = m ? RATED_KINDS.find((k) => k === m[2]) : undefined;
  return m && kind ? { score: Number(m[1]), kind } : null;
}

/** A message's buttons, top to bottom: the five rating buttons, the review form on good news, then its page. */
export function keyboardFor(m: TelegramMessage): { text: string; url?: string; callback_data?: string }[][] {
  return [
    ...(m.rating ? [[1, 2, 3, 4, 5].map((n) => ({ text: String(n), callback_data: ratingData(n, m.rating!) }))] : []),
    ...(m.review ? [[{ text: REVIEW_BUTTON, url: m.review }]] : []),
    [{ text: m.button, url: m.url }],
  ];
}

export const REVIEW_BUTTON = "Leave a review";

/** The email's rating question (convex/caseAlerts.ts), for the buttons under a decision. */
export const RATING_QUESTION = "How useful were these alerts? Tap a number below, from 1 (not useful) to 5 (very useful).";

/** The review ask on good news, before its button; it keeps its exclamation mark, as the notes' does. */
export const REVIEW_LINE = "If you have a minute, a short review would mean a lot!";

/** The email's next steps (convex/lib/alertNextSteps.ts), worded for a chat: each step's sentence, then its link. */
export function nextStepsLines(next: NextSteps | null): string[] {
  if (!next || next.steps.length === 0) return [];
  return ["What comes next:", ...next.steps.flatMap((s) => ["", `${s.title}. ${s.body}`, ...(s.link ? [`${s.link.text}: ${s.link.href}`] : [])])];
}

/** The lines a decision ends with: the rating question when it's asked, then the review ask on good news. */
function askLines(rate: boolean, review: boolean): string[] {
  if (!rate && !review) return [];
  return ["", ...(rate ? [RATING_QUESTION] : []), ...(review ? [REVIEW_LINE] : [])];
}

/** Every message's way out; Telegram shows /stop as a tap that sends it. */
export const STOP_LINE = "Send /stop to stop every alert in this chat.";

export const ALREADY_REPLY = `This chat already gets these alerts.\n\n${STOP_LINE}`;
export const EXPIRED_REPLY = "That link has expired or was already used. Make a new one on the page you came from.";
export const CHAT_FULL_REPLY = `This chat follows ${FOLLOWS_PER_CHAT} alerts, the most one chat can. Send /stop to clear them, then start again.`;
export const STOPPED_REPLY = "Stopped. This chat won't get any more alerts from PERM Tracker. You can start again from any alert on the site.";
export const NOTHING_TO_STOP_REPLY = "This chat had no alerts to stop.";

/**
 * The answer to a bare /start, /help or any other command: what the bot follows and how to ask, one line for each
 * command in the menu (convex/lib/telegramCommands.ts). `on`: which switched commands are on, the account's
 * (convex/lib/telegramAccount.ts) and /month (convex/lib/monthAlerts.ts), so their lines are in it as they're in the menu.
 */
export function helpReply(on: { account: boolean; month: boolean }): string {
  return [
    "PERM Tracker's alerts, here in Telegram.",
    "",
    "Tell me what to follow, and I'll message you when it moves:",
    "/case and a DOL case number: a PERM case (G-100-...), a wage request (P-100-...), an LCA (I-200-...) or an H-2 filing",
    "/uscis and a USCIS receipt number, three letters and ten digits, with its form if you like: /uscis EAC3512345678 I-485",
    "/block and a receipt block, such as /block IOE09366",
    "/bulletin and a visa bulletin line, such as /bulletin EB-2 India or /bulletin F2A Mexico",
    "/queue, DOL's queue and the month you filed, such as /queue PERM 2025-11",
    ...(on.month ? ["/month, a USCIS form and the month you filed it, such as /month I-485 2025-11"] : []),
    "You can also send a number or a line on its own. To follow an employer, use Get it on Telegram on its page.",
    "",
    "/today (or /daily now) sends the day's figures so far: PERM, wage requests, USCIS decisions, the bulletin and more. /today uscis perm sends just those parts.",
    "/daily sends them each evening, the parts you choose.",
    "/office and a USCIS office, such as /office Hartford, sends its I-485 and citizenship times. A form, such as /office I-130, sends the time USCIS posts for it.",
    "/consulate and a city, such as /consulate Mumbai, sends where NVC is scheduling interviews there.",
    "/wages, a job and a place, such as /wages software developer in Austin, sends DOL's four wage levels there and the H-1B lottery chance DHS estimated at each.",
    "/premium and a form, such as /premium I-140, sends its premium processing clock.",
    "/h1b and your first day in H-1B status, such as /h1b 2023-03-01, sends the day its six years end and the last day to file the PERM. Add your days outside the U.S. and the PERM's filing day if you have them.",
    "/approvals and a form, such as /approvals I-485, sends how many USCIS approved this month and the months they were filed. Add a month or a range for another time. You can also just ask: which I-485s are being approved this month?",
    "/court and a city, such as /court Miami, sends how many cases that immigration court has waiting and its median wait.",
    "/records and a list, such as /records layoffs or /records detention October 2026, sends that month's ICE detention, border encounters or layoff notices. /records courts sends a year of the immigration courts.",
    "/tps sends how many TPS applications are waiting and USCIS's median time to decide them.",
    "/refusals sends the grounds State refused the most visas on in its newest year.",
    "/nvc sends where the National Visa Center is this week.",
    "/list shows what this chat follows. Add words to narrow or sort it: /list receipts approved, /list newest.",
    ...(on.account
      ? [
          "/mine shows your PERM Tracker account's road and alerts, once this chat is linked: choose Connect Telegram in Settings on permtracker.app, then send /link and the code. /unlink undoes it.",
        ]
      : []),
    "To stop one alert, send /stop and its number.",
    STOP_LINE,
  ].join("\n");
}
export const HELP_REPLY = helpReply({ account: false, month: false });

/**
 * How to use a follow command, when the words after it aren't what it follows (or there are none). An employer can't
 * be followed from the chat: its follow needs the employer's page, which looks the name up in our records.
 */
export const FOLLOW_HOW: Record<TelegramTarget["kind"], string> = {
  case: "Send /case and the DOL case number, such as a PERM case number starting G-100.",
  receipt: "Send /uscis and the USCIS receipt number: three letters and ten digits. Add its form if you like: /uscis EAC3512345678 I-485.",
  block: "Send /block and the receipt block, such as /block IOE09366. To hear about one form's cases only, add the form: /block IOE09366 I-485.",
  bulletin: "Send /bulletin and the visa bulletin line, such as /bulletin EB-2 India or /bulletin F2A Mexico.",
  queue: "Send /queue, DOL's queue and the month you filed, such as /queue PERM 2025-11. The wage queues are OEWS and non-OEWS: /queue OEWS 2025-11, /queue H-1B OEWS 2025-11 for an H-1B job's request, or /queue H-2B 2026-10 or /queue CW-1 2026-10 for those jobs' requests.",
  month: `Send /month, the USCIS form and the month you filed it, such as /month I-485 2025-11. The forms are ${MONTH_FORMS.join(", ")}.`,
  employer: `To follow an employer's PERM cases, find it at ${SITE_URL}/perm-employers and use Get it on Telegram on its page.`,
};

/** The answer to a message the bot can't read as anything to follow. Nothing in it is kept. */
export function unknownReply(on: Parameters<typeof helpReply>[0]): string {
  return `I didn't recognize that.\n\n${helpReply(on)}`;
}
export const UNKNOWN_REPLY = unknownReply({ account: false, month: false });

/** A question the site answers, said back with the page that answers it. */
export function questionReply(asked: { question: string; page: string; says?: { full: string } }): string {
  if (asked.says) return `${asked.question}\n\n${asked.says.full}\n\nHow it's counted: ${SITE_URL}${asked.page}`;
  return `${asked.question}\n\nAnswered here: ${SITE_URL}${asked.page}`;
}

/** What someone's USCIS account shows, sent to the chat: it's read on the site, in their own browser. */
export const ACCOUNT_ANSWER_REPLY =
  "That looks like it's from your USCIS account. Paste it here to read it: https://permtracker.app/uscis-account-reader\n\n" +
  "It's read in your own browser, and you can save it to your case there. I didn't keep your message. " +
  "It can hold your name and A-Number, so delete it from this chat.";

/** The words a person sent, said back plainly and cut short. */
const echo = (text: string) => `“${text.trim().replace(/\s+/g, " ").slice(0, 60)}”`;

/** /stop with words the chat follows nothing by. */
export function notFollowedReply(text: string): string {
  return `This chat doesn't follow anything matching ${echo(text)}. /list shows what it follows.`;
}

/** /stop with words that fit more than one follow: each, and how to name one. */
export function stopWhichReply(matches: readonly ChatFollow[]): string {
  // A chat holds at most FOLLOWS_PER_CHAT follows, so the list always fits one message.
  return [
    `That matches ${matches.length} alerts:`,
    ...matches.map((f) => `- ${followLine(f.target)}`),
    "",
    "Send /stop with the whole number or line of the one to stop. /stop alone stops every alert in this chat.",
  ].join("\n");
}

/** One follow stopped, and what the chat still follows. */
export function stoppedOneReply(stopped: ChatFollow, left: number): string {
  const rest = left === 0 ? "This chat doesn't follow anything now." : `This chat still follows ${left === 1 ? "one alert" : `${left} alerts`}. /list shows them.`;
  return `Stopped: ${followLine(stopped.target)}. ${rest}`;
}

/** Added to /stop's answer when the chat was linked to an account (convex/telegramAccount.ts). */
export const STOPPED_UNLINKED_LINE = "It's no longer linked to your PERM Tracker account.";

/** What one follow is, in a line of /list (and what /list's search and /stop's words find it by). */
export function followLine(t: TelegramTarget): string {
  switch (t.kind) {
    case "case":
      return `DOL case ${t.caseNumber}`;
    case "receipt":
      return `USCIS receipt ${t.receipt}`;
    case "block":
      return t.form ? `the ${t.form} cases in receipt block ${t.block}` : `receipt block ${t.block}`;
    case "bulletin":
      return lineName(t.category ?? "", (t.country ?? "worldwide") as CountryKey);
    case "queue":
      return `DOL's ${queueLabel(asQueue(t.queue))} reaching ${formatMonth(t.filingMonth) ?? t.filingMonth}`;
    case "month":
      return `USCIS reaching ${formMonthWords(t.form ?? "", t.filingMonth ?? "")}`;
    case "employer":
      return `DOL's moves on the PERM cases at ${t.employerName ?? t.employer}`;
  }
}

/** A follow's queue, read back: anything else stored is the PERM queue, as an email row without one is. */
function asQueue(q: string | undefined): DolQueue {
  return isDolQueue(q) ? q : "perm";
}

/** /list's last lines: how to narrow it, and how to stop one alert (convex/lib/telegramList.ts). */
export const LIST_FOOT = "Filter or sort: /list receipts, /list approved, /list newest. To stop one alert, send /stop and its number.";

const alertCount = (n: number) => (n === 1 ? "1 alert" : `${n} alerts`);

/** A follow's line: what it is, a receipt's form, and the status it last read, as the agency printed it. */
function listLine(f: ChatFollow): string {
  const form = f.target.kind === "receipt" && f.form ? ` (${f.form})` : "";
  return `- ${followLine(f.target)}${form}${f.status ? `: ${f.status}` : ""}`;
}

/**
 * /list: the follows its words kept (`chooseFollows`), in their order, each with the status it last read; or that none
 * match, said with the words; or how to start when the chat follows nothing.
 */
export function listReply(shown: readonly ChatFollow[], opts: { total: number; ask: ListAsk }): string {
  const { total, ask } = opts;
  if (total === 0) {
    return `This chat doesn't follow anything yet. Send a DOL case number, a USCIS receipt, a receipt block or a visa bulletin line to start.\n\n${STOP_LINE}`;
  }
  const words = `“${ask.words}”`;
  if (shown.length === 0) return compose([`None of this chat's ${alertCount(total)} match ${words}. /list shows them all.`, "", LIST_FOOT], STOP_LINE);
  const order = ask.sort === "newest" ? ", newest news first" : ask.sort === "number" ? ", by number" : "";
  const head = ask.filtered
    ? `${shown.length} of this chat's ${alertCount(total)} ${shown.length === 1 ? "matches" : "match"} ${words}${order}:`
    : `This chat follows ${shown.length === 1 ? "one alert" : `${shown.length} alerts`}${order}:`;
  return compose([head, ...shown.map(listLine), "", LIST_FOOT], STOP_LINE);
}

/** Joined with blank lines, and cut so a status of any length still fits one message with its way out. */
function compose(body: string[], tail: string): string {
  const text = body.join("\n");
  const room = TEXT_MAX - tail.length - 2;
  const fitted = text.length <= room ? text : `${text.slice(0, room - 1).trimEnd()}…`;
  return `${fitted}\n\n${tail}`;
}

/** What DOL's record holds for a case, the email's own inputs to its next steps (`nextStepsFor`). */
export interface CaseRecord {
  priorityDate?: string | null;
  certifiedOn?: string | null;
  employerName?: string | null;
  jobTitle?: string | null;
}

/** The last word on a filing whose next step the chat still waits for, and until when. */
function afterIssueLine(caseNumber: string): string {
  const step = stepOf(caseNumber);
  if (step?.id === "h2a") {
    return `DOL has approved this job order, so this is the last message about its status. For ${step.windowDays} days, we'll tell you here about an H-2A application that may follow it.`;
  }
  const until = step?.windowDays ? "For a year, the longest a wage determination lasts" : "Until the wage determination expires";
  return `DOL has issued this wage, so this is the last message about its status. ${until}, we'll tell you here about ${step?.application ?? "a PERM application"} that may follow it.`;
}

/**
 * A DOL case's move. A decision is level with the email: good news (the congratulations note's own rule,
 * `noteProgram`) opens with congratulations, every decision carries the email's next steps (`nextStepsFor`, the same
 * call with the same inputs), `rate` (the rating switches) adds the rating question and its buttons, and good news
 * ends with the review ask and its button after them.
 */
export function caseMessage(a: { caseNumber: string; from: string; to: string; isFinal: boolean; record?: CaseRecord; rate?: boolean }): TelegramMessage {
  const program = programOf(a.caseNumber);
  const good = a.isFinal && noteProgram(a.caseNumber, a.to) !== null;
  const rate = a.isFinal && a.rate === true;
  const next = nextStepsFor({
    program,
    caseNumber: a.caseNumber,
    status: a.to,
    isFinal: a.isFinal,
    approved: isProgramApproval(program, a.to),
    priorityDate: program === "perm" ? (a.record?.priorityDate ?? null) : null,
    certifiedOn: a.record?.certifiedOn ?? null,
    employerName: a.record?.employerName ?? null,
    jobTitle: a.record?.jobTitle ?? null,
    channel: "telegram",
  });
  const congrats = good ? [congratsLine({ program: noteProgram(a.caseNumber, a.to)!, caseNumber: a.caseNumber }), ""] : [];
  const lines = [...congrats, ...caseChangeLines({ noun: programNoun(program), caseNumber: a.caseNumber, from: a.from, to: a.to })];
  // What the follow does next is the channel's own rule (CASE_LIFETIME.telegram), said the way the policy says it. An
  // issued wage goes on looking for its PERM (convex/lib/caseWatchRules.ts).
  const after = !a.isFinal
    ? "We'll tell you here if it moves again."
    : CASE_LIFETIME.telegram === "decision" && !decisionEnds(CASE_LIFETIME.telegram, a.caseNumber, a.to, a.isFinal)
      ? afterIssueLine(a.caseNumber)
      : CASE_LIFETIME.telegram === "decision"
        ? "DOL has decided this case, so this is the last message about it."
        : "DOL has decided this case. We'll keep watching it for a year in case it's appealed or reopened, and tell you here only if it moves.";
  const steps = nextStepsLines(next);
  return {
    text: compose([...lines, "", after, ...(steps.length ? ["", ...steps] : []), ...askLines(rate, good)], STOP_LINE),
    url: `${SITE_URL}/perm-case-status?case=${encodeURIComponent(a.caseNumber)}`,
    button: "Open the case",
    ...(rate ? { rating: "case" as const } : {}),
    ...(good ? { review: reviewUrlWithRating(undefined, "telegram") } : {}),
  };
}

/** DOL's queue reached the month the chat follows: the email's opening, and the end of this one-time alert. */
export function queueMessage(a: QueueReached & { asOf: string; source: QueueSource }): TelegramMessage {
  return {
    text: compose([...queueReachedLines(a), "", "This is the only message about this month, so this alert has ended."], STOP_LINE),
    url: QUEUE_PAGE_URL,
    button: "Open the queue",
    figures: true,
  };
}

/** USCIS reached the filing month the chat follows: the email's own lines and links, and the end of this one-time alert. */
export function monthMessage(a: { form: string; filingMonth: string; reached: string; asOf: string | null }): TelegramMessage | null {
  const target = isMonthForm(a.form) ? monthTarget(a.form) : null;
  if (!target) return null;
  return {
    text: compose([...target.news(a.filingMonth, a.reached, a.asOf), "", "This is the only message about this month, so this alert has ended."], STOP_LINE),
    url: `${SITE_URL}${formMonthPage(a.form, a.filingMonth)}`,
    button: "Open the month",
    figures: true,
  };
}

/** DOL moved an employer's cases as a group: the employer email's lines, one move to a line. */
export function employerMessage(a: { employerName: string; url: string; rows: readonly { dateLabel: string; sentence: string }[] }): TelegramMessage {
  return {
    text: compose([`${a.employerName}, an employer you follow on PERM Tracker:`, "", ...a.rows.map((r) => `Recorded ${r.dateLabel}: ${r.sentence}.`)], STOP_LINE),
    url: a.url,
    button: "Open the employer",
    figures: true,
  };
}

/** A filing that may follow a wage request or job order the chat follows: the match email's words, one filing a message. */
export function matchMessage(m: MatchTold): TelegramMessage {
  const f = matchFacts(m);
  const perm = m.candidate.caseNumber;
  return {
    text: compose(
      [
        matchTitle(m.pwdCaseNumber, { named: m.candidate.named }),
        "",
        `${matchLead({ ...m, since: f.since, employerName: f.employerName, named: m.candidate.named })}:`,
        "",
        `${perm}, filed ${f.filedOn}`,
        `${f.permEmployer}, ${f.permTitle}`,
        "",
        matchCaveat(m.pwdCaseNumber, { named: m.candidate.named }),
        "",
        `To follow that case too, send its number here: ${perm}`,
      ],
      STOP_LINE,
    ),
    url: matchCaseUrl(perm),
    button: `Open the ${stepOf(m.pwdCaseNumber)?.nextNoun ?? "PERM case"}`,
  };
}

/**
 * A receipt's move. A final status (its group, `isFinalStatus`) is level with the email: good news (the notes' own
 * rule, `receiptGoodNews`) opens with congratulations, and it carries the email's receipt steps (`receiptNextSteps`).
 * The rating is asked once, on the decision itself (an approval, or a status that isn't good news), never again for
 * the card's later steps; the review ask follows it on good news.
 */
export function receiptMessage(a: {
  receipt: string;
  form: string | null | undefined;
  from: string;
  to: string;
  /** USCIS's status group, as the checker read it; unknown, the move is told plainly. */
  group?: string | null;
  rate?: boolean;
}): TelegramMessage {
  const group = a.group ?? undefined;
  const isFinal = isFinalStatus(group, a.to);
  const good = isFinal && receiptGoodNews(group, a.to);
  // The decision itself: an approval, or a final status that isn't good news; never the card's later steps.
  const decision = isFinal && (!good || isReceiptApproval(a.to));
  const rate = decision && a.rate === true;
  const review = decision && good;
  const congrats = good ? [congratsLine({ program: "receipt", caseNumber: a.receipt, form: a.form ?? undefined, status: a.to }), ""] : [];
  const steps = isFinal || asksForAnswer(group, a.to) ? nextStepsLines(receiptNextSteps([{ form: a.form ?? null, toStatus: a.to, tone: groupTone(group), isFinal }])) : [];
  const lines = [...congrats, receiptChangeSentence(a.receipt), "", ...receiptChangeLines(a), ...(steps.length ? ["", ...steps] : []), ...askLines(rate, review)];
  return {
    text: compose(lines, STOP_LINE),
    url: receiptPageUrl(a.receipt),
    button: "Open the receipt",
    ...(rate ? { rating: "receipt" as const } : {}),
    ...(review ? { review: reviewUrlWithRating(undefined, "telegram") } : {}),
  };
}

export function blockMessage(a: {
  block: string;
  form: string | undefined;
  keys: readonly string[];
  snap: BlockNewsSnapshot;
}): TelegramMessage {
  // In a chat the approvals read day by day.
  const news = blockNews(a.block, a.form, a.keys, a.snap, (days, asOf) => approvalDaysLine(days, asOf, easternDay()));
  const lines = news.lines.length > 0 ? news.lines : ["There's news about this block."];
  return { text: compose([news.subject, "", ...lines], STOP_LINE), url: blockUrl(a.block, a.form), button: "Open the block", figures: true };
}

export function bulletinMessage(a: { accepted?: string | null; month: string; category: string; country: string; from: string; to: string }): TelegramMessage {
  return {
    text: compose([...bulletinChangeLines(a), ...(a.accepted ? ["", a.accepted] : [])], STOP_LINE),
    url: `${SITE_URL}${linePath(a.category, a.country as CountryKey)}`,
    button: "Open the line",
  };
}

/** The reply when a chat starts with a good code: what it'll hear about, and the way out. */
export function linkedReply(t: TelegramTarget, approvals?: string | null): string {
  let what: string;
  switch (t.kind) {
    case "case":
      what =
        t.caseNumber && stepAfter(t.caseNumber)
          ? `when DOL's status for ${t.caseNumber} changes, and ${onceActed(stepAfter(t.caseNumber)!)}about ${stepAfter(t.caseNumber)!.application} that may follow it.`
          : `when DOL's status for ${t.caseNumber} changes.`;
      break;
    case "receipt":
      what = `when USCIS changes the status of ${t.receipt}${t.form ? ` (${t.form})` : ""}, usually within the hour.`;
      break;
    case "block":
      what = `when there's news about ${t.form ? `the ${t.form} cases in ${t.block}` : `every form's cases in ${t.block}`}.`;
      break;
    case "bulletin":
      what = `when ${lineName(t.category ?? "", (t.country ?? "worldwide") as CountryKey)} moves in a new visa bulletin.`;
      break;
    case "queue":
      what = `once, when DOL's ${queueLabel(asQueue(t.queue))} reaches ${formatMonth(t.filingMonth) ?? t.filingMonth}.`;
      break;
    case "month":
      what = `once, when our large sample of USCIS receipts (${IOE_NUMBERS}) shows at least half the ${formMonthWords(t.form ?? "", t.filingMonth ?? "")} decided. It's about the month as a whole, so your own case may be decided sooner or later.`;
      break;
    case "employer":
      what = `on a day DOL moves the PERM cases at ${t.employerName ?? t.employer} as a group.`;
      break;
  }
  return `Done. You'll get a message here ${what}${approvals ? `\n\n${approvals}` : ""}\n\n${STOP_LINE}`;
}

// ============================================================================
// A chat linked to an account (convex/telegramAccount.ts)
// ============================================================================

const SETTINGS_URL = `${SITE_URL}/settings`;
const HOME_URL = `${SITE_URL}/dashboard`;

export const ACCOUNT_OFF_REPLY = "Linking this chat to a PERM Tracker account isn't available yet. Every alert here works without one.";
export const LINK_HOW_REPLY = `To link this chat to your PERM Tracker account, choose Connect Telegram in Settings (${SETTINGS_URL}), then send /link and the code it shows. The code works once, for 15 minutes.`;
export const LINK_EXPIRED_REPLY = `That code has expired or was already used. Make a new one in Settings: ${SETTINGS_URL}`;
export const LINK_TOO_MANY_REPLY = "That's enough codes for one hour. Make a new one in Settings and try again later.";
export const ACCOUNT_LINKED_REPLY = "Done. This chat is linked to your PERM Tracker account. Send /mine to see your road and your alerts. /unlink undoes it.";
export const UNLINKED_REPLY = "Unlinked. This chat is no longer linked to a PERM Tracker account. Its alerts stay on; /stop ends them.";
export const NOT_LINKED_REPLY = `This chat isn't linked to a PERM Tracker account. ${LINK_HOW_REPLY}`;
/** /mine for an account on the managing side: its cases are other people's, so it has no road of its own here. */
const MANAGING_LINE = `Your account manages cases for others, so there's no road of your own to show. Your cases are at ${SITE_URL}/cases`;
export const MANAGING_MINE_REPLY = `${MANAGING_LINE}. To follow one of them here, send its number.`;

/** One of the account's roads as /mine shows it: its name, the step it's on, the numbers it holds and its page. */
export interface MineRoad {
  title: string;
  step: string | null;
  /** The last day to file its I-140, or that it's filed (savedFilingDay.ts). */
  filing?: string;
  numbers: readonly { label: string; value: string }[];
  url: string;
}

/**
 * /mine: the account's roads (its own first, then its household's: convex/lib/digestRoads.ts), each with its step as
 * its page's header says it (nowStepLabel) and its numbers; the account's own H-1B; the alerts emailed to its proved
 * address (Settings' list, convex/lib/mailKinds.ts `subscriptionRows`); and what this chat follows. Never the address.
 */
export function mineReply(a: {
  /** The account is someone waiting on their own green card (convex/lib/audience.ts `sideOf`); else it manages cases. */
  waiting: boolean;
  roads: readonly MineRoad[];
  alerts: readonly { detail: string; note?: string }[];
  chatFollows: number;
}): string {
  const roads = !a.waiting
    ? ["", MANAGING_LINE]
    : a.roads.length
      ? a.roads.flatMap((r) => ["", r.step ? `${r.title}: ${r.step}` : r.title, ...(r.filing ? [r.filing] : []), ...r.numbers.map((n) => `${n.label} ${n.value}`), r.url])
      : ["", `Your account has no green card road yet. Add your case number or a receipt on your home page: ${HOME_URL}`];
  const alerts = a.alerts.length ? ["", "Emailed to you:", ...a.alerts.map((x) => `- ${x.detail}${x.note ? ` ${x.note}` : ""}`)] : [];
  const numbers = a.roads.some((r) => r.numbers.length > 0);
  const chat =
    a.chatFollows === 0
      ? `This chat doesn't follow anything yet.${numbers ? " Send /mine follow to follow your road's numbers here." : ""}`
      : `This chat follows ${a.chatFollows === 1 ? "one alert" : `${a.chatFollows} alerts`}. /list shows them.${numbers ? " /mine follow adds your road's numbers." : ""}`;
  return compose(["Your PERM Tracker account", ...roads, ...alerts, "", chat], "/unlink unlinks this chat from your account.");
}

/** /mine follow: what following the road's numbers in this chat did, number by number. */
export function mineFollowReply(results: readonly { label: string; value: string; outcome: "added" | "already" | "refused" }[], stoppedBy: string | null): string {
  if (results.length === 0 && !stoppedBy) return `Your road holds no numbers to follow yet. Add them on your home page: ${HOME_URL}`;
  const word = { added: "now followed here", already: "already followed here", refused: "couldn't be followed" } as const;
  return compose(
    [
      "Your road's numbers:",
      ...results.map((r) => `- ${r.label} ${r.value}: ${word[r.outcome]}`),
      ...(stoppedBy ? ["", stoppedBy] : []),
    ],
    STOP_LINE,
  );
}
