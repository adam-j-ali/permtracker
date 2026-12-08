/**
 * What a Telegram alert says (convex/telegramAlerts.ts): the alert email's own opening lines
 * (convex/lib/alertChangeWords.ts, and `blockNews` for a block), the one way out, and a button to the page.
 *
 * A message names only what its chat follows: the case, the receipt, the block or the bulletin line the person asked
 * for, and for a wage request it follows, the PERM case that may follow it (`matchMessage`, the match email's words).
 * Never an email address, and never any other receipt or case. Plain text (no parse mode), so nothing in a status can
 * turn into markup.
 */
import { blockNews, blockUrl } from "../blockAlerts";
import { bulletinChangeLines, caseChangeLines, receiptChangeLines, receiptChangeSentence } from "./alertChangeWords";
import type { BlockCounts } from "./blockUpdate";
import { lineName, lineSlug } from "./bulletinLineNames";
import { SITE_URL } from "./links";
import type { CountryKey } from "./perm/calculators/priorityDate";
import { receiptPageUrl } from "./uscisWatch";
import type { TelegramTarget } from "./telegramKinds";
import { FOLLOWS_PER_CHAT } from "./alertBudgets";
import { programNoun, programOf } from "../../src/lib/flagCaseNumber";
import { CASE_LIFETIME, decisionEnds } from "./caseWatchRules";
import { isPermWageRequest } from "./alertNextSteps";
import { MATCH_CAVEAT, MATCH_TITLE, matchCaseUrl, matchFacts, type MatchTold } from "./matchWords";
import { type DolQueue, queueLabel } from "./mailKinds";
import { QUEUE_PAGE_URL, queueReachedLines, type QueueReached, type QueueSource } from "./queueReachedWords";
import { formatMonth } from "../../src/lib/dolFormat";

/** Telegram's limit for one message's text. */
export const TEXT_MAX = 4096;

export interface TelegramMessage {
  text: string;
  /** The page the message's one button opens. */
  url: string;
  button: string;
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
 * command in the menu (convex/lib/telegramCommands.ts).
 */
export const HELP_REPLY = [
  "PERM Tracker's alerts, here in Telegram.",
  "",
  "Tell me what to follow, and I'll message you when it moves:",
  "/case and a DOL case number, such as a PERM case (G-100-...)",
  "/uscis and a USCIS receipt number: three letters and ten digits",
  "/block and a receipt block, such as /block IOE09366",
  "/bulletin and a visa bulletin line, such as /bulletin EB-2 India",
  "/queue, DOL's queue and the month you filed, such as /queue PERM 2025-11",
  "You can also send a number or a line on its own. To follow an employer, use Get it on Telegram on its page.",
  "",
  "/today (or /daily now) sends the day's figures so far: PERM, wage requests, USCIS decisions, the bulletin and more. /today uscis perm sends just those parts.",
  "/daily sends them each evening, the parts you choose.",
  "/list shows what this chat follows.",
  STOP_LINE,
].join("\n");

/**
 * How to use a follow command, when the words after it aren't what it follows (or there are none). An employer can't
 * be followed from the chat: its follow needs the employer's page, which looks the name up in our records.
 */
export const FOLLOW_HOW: Record<TelegramTarget["kind"], string> = {
  case: "Send /case and the DOL case number, such as a PERM case number starting G-100.",
  receipt: "Send /uscis and the USCIS receipt number: three letters and ten digits.",
  block: "Send /block and the receipt block, such as /block IOE09366. To hear about one form's cases only, add the form: /block IOE09366 I-485.",
  bulletin: "Send /bulletin and the visa bulletin line, such as /bulletin EB-2 India.",
  queue: "Send /queue, DOL's queue and the month you filed, such as /queue PERM 2025-11. The wage queues are OEWS and non-OEWS: /queue OEWS 2025-11.",
  employer: `To follow an employer's PERM cases, find it at ${SITE_URL}/perm-employers and use Get it on Telegram on its page.`,
};

/** The answer to a message the bot can't read as anything to follow. Nothing in it is kept. */
export const UNKNOWN_REPLY = `I didn't recognize that.\n\n${HELP_REPLY}`;

/** What one follow is, in a line of /list. */
function followLine(t: TelegramTarget): string {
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
    case "employer":
      return `DOL's moves on the PERM cases at ${t.employerName ?? t.employer}`;
  }
}

/** A follow's queue, read back: anything else stored is the PERM queue, as an email row without one is. */
function asQueue(q: string | undefined): DolQueue {
  return q === "pwd-oews" || q === "pwd-nonoews" ? q : "perm";
}

/** /list: what the chat follows now, or how to start. */
export function listReply(open: TelegramTarget[]): string {
  if (open.length === 0) {
    return `This chat doesn't follow anything yet. Send a DOL case number, a USCIS receipt, a receipt block or a visa bulletin line to start.\n\n${STOP_LINE}`;
  }
  const head = open.length === 1 ? "This chat follows one alert:" : `This chat follows ${open.length} alerts:`;
  return [head, ...open.map((t) => `- ${followLine(t)}`), "", STOP_LINE].join("\n");
}

/** Joined with blank lines, and cut so a status of any length still fits one message with its way out. */
function compose(body: string[], tail: string): string {
  const text = body.join("\n");
  const room = TEXT_MAX - tail.length - 2;
  const fitted = text.length <= room ? text : `${text.slice(0, room - 1).trimEnd()}…`;
  return `${fitted}\n\n${tail}`;
}

export function caseMessage(a: { caseNumber: string; from: string; to: string; isFinal: boolean }): TelegramMessage {
  const lines = caseChangeLines({ noun: programNoun(programOf(a.caseNumber)), caseNumber: a.caseNumber, from: a.from, to: a.to });
  // What the follow does next is the channel's own rule (CASE_LIFETIME.telegram), said the way the policy says it. An
  // issued wage goes on looking for its PERM (convex/lib/caseWatchRules.ts).
  const after = !a.isFinal
    ? "We'll tell you here if it moves again."
    : CASE_LIFETIME.telegram === "decision" && !decisionEnds(CASE_LIFETIME.telegram, a.caseNumber, a.to, a.isFinal)
      ? "DOL has issued this wage, so this is the last message about its status. Until the wage determination expires, we'll tell you here about a PERM application that may follow it."
      : CASE_LIFETIME.telegram === "decision"
        ? "DOL has decided this case, so this is the last message about it."
        : "DOL has decided this case. We'll keep watching it for a year in case it's appealed or reopened, and tell you here only if it moves.";
  return { text: compose([...lines, "", after], STOP_LINE), url: `${SITE_URL}/perm-case-status?case=${encodeURIComponent(a.caseNumber)}`, button: "Open the case" };
}

/** DOL's queue reached the month the chat follows: the email's opening, and the end of this one-time alert. */
export function queueMessage(a: QueueReached & { asOf: string; source: QueueSource }): TelegramMessage {
  return {
    text: compose([...queueReachedLines(a), "", "This is the only message about this month, so this alert has ended."], STOP_LINE),
    url: QUEUE_PAGE_URL,
    button: "Open the queue",
  };
}

/** DOL moved an employer's cases as a group: the employer email's lines, one move to a line. */
export function employerMessage(a: { employerName: string; url: string; rows: readonly { dateLabel: string; sentence: string }[] }): TelegramMessage {
  return {
    text: compose([`${a.employerName}, an employer you follow on PERM Tracker:`, "", ...a.rows.map((r) => `Recorded ${r.dateLabel}: ${r.sentence}.`)], STOP_LINE),
    url: a.url,
    button: "Open the employer",
  };
}

/** A PERM case that may follow a wage request the chat follows: the match email's words, one PERM a message. */
export function matchMessage(m: MatchTold): TelegramMessage {
  const f = matchFacts(m);
  const perm = m.candidate.caseNumber;
  return {
    text: compose(
      [
        MATCH_TITLE,
        "",
        `DOL issued the prevailing wage for ${m.pwdCaseNumber} on ${f.issuedOn}. Since then, ${f.employerName} has filed a PERM application for the same job title:`,
        "",
        `${perm}, filed ${f.filedOn}`,
        `${f.permEmployer}, ${f.permTitle}`,
        "",
        MATCH_CAVEAT,
        "",
        `To follow that case too, send its number here: ${perm}`,
      ],
      STOP_LINE,
    ),
    url: matchCaseUrl(perm),
    button: "Open the PERM case",
  };
}

export function receiptMessage(a: { receipt: string; form: string | null | undefined; from: string; to: string }): TelegramMessage {
  const lines = [receiptChangeSentence(a.receipt), "", ...receiptChangeLines(a)];
  return { text: compose(lines, STOP_LINE), url: receiptPageUrl(a.receipt), button: "Open the receipt" };
}

export function blockMessage(a: {
  block: string;
  form: string | undefined;
  keys: readonly string[];
  snap: { byForm: Record<string, BlockCounts>; summaryOf?: string; summaryFrom?: string; summaryByForm?: Record<string, BlockCounts> };
}): TelegramMessage {
  const news = blockNews(a.block, a.form, a.keys, a.snap);
  const lines = news.lines.length > 0 ? news.lines : ["There's news about this block."];
  return { text: compose([news.subject, "", ...lines], STOP_LINE), url: blockUrl(a.block, a.form), button: "Open the block" };
}

export function bulletinMessage(a: { month: string; category: string; country: string; from: string; to: string }): TelegramMessage {
  return {
    text: compose(bulletinChangeLines(a), STOP_LINE),
    url: `${SITE_URL}/visa-bulletin/categories/${lineSlug(a.category, a.country as CountryKey)}`,
    button: "Open the line",
  };
}

/** The reply when a chat starts with a good code: what it'll hear about, and the way out. */
export function linkedReply(t: TelegramTarget): string {
  let what: string;
  switch (t.kind) {
    case "case":
      what =
        t.caseNumber && isPermWageRequest(t.caseNumber)
          ? `when DOL's status for ${t.caseNumber} changes, and once DOL issues the wage, about a PERM application that may follow it.`
          : `when DOL's status for ${t.caseNumber} changes.`;
      break;
    case "receipt":
      what = `when USCIS changes the status of ${t.receipt}. We check it every 4 hours.`;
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
    case "employer":
      what = `on a day DOL moves the PERM cases at ${t.employerName ?? t.employer} as a group.`;
      break;
  }
  return `Done. You'll get a message here ${what}\n\n${STOP_LINE}`;
}
