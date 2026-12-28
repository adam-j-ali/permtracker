/**
 * /list's filters and sorts, and the follow /stop's words name (convex/telegramAlerts.ts `listChat`, `unfollowChat`).
 * Pure: the mutations read a chat's open follows, with the status each last read, and this module chooses.
 *
 * /list's words, in any order, each one of:
 * - a kind: cases (or dol) and each program (perm, wage, lca, h-2, h-1b), receipts (or uscis) and each form by its
 *   number or a name people use (i-485, ead, niw: convex/lib/roadNumbers.ts `formOfWords`), blocks, bulletin, queue,
 *   month (a USCIS form's filing month), employers. Two kinds keep either.
 * - a status, on the cases and receipts that have one read: approved (or certified), denied, rfe (or rfi), decided,
 *   pending (or open, waiting). Two statuses keep either; a kind and a status keep both.
 * - a sort: newest (the newest news first), oldest (the order followed, the default), number (A to Z).
 * - anything else: a part of a number, a line or a name to find ("IOE09", "india").
 */
import { isFinalStatus, isIntentNotice } from "./uscisWatch";
import { sameTarget, type TelegramTarget } from "./telegramKinds";
import { formOfWords } from "./roadNumbers";
import { followLine } from "./telegramWords";
import { canonicalStatus } from "../../src/lib/caseStatusVocabulary";
import { isProgramApproval, programOf, type FlagProgram } from "../../src/lib/flagCaseNumber";

/** One open follow of a chat, as /list reads it. */
export interface ChatFollow {
  /** The follow's row, so a stop can close it. */
  id?: string;
  target: TelegramTarget;
  /** The status the follow last read or told: DOL's for a case, USCIS's for a receipt. */
  status?: string | null;
  /** USCIS's status group for a receipt, as the checker read it. */
  group?: string | null;
  /** A receipt's form: as the person named it, else as USCIS's records show it. */
  form?: string | null;
  /** A DOL case whose decision the follow saw. */
  decided?: boolean;
  /** When it last had news: a receipt's newest status, or the last message told. */
  movedAt?: number | null;
  createdAt: number;
}

export type ListSort = "followed" | "newest" | "number";
type Kind = "case" | FlagProgram | "h1b" | "receipt" | "block" | "bulletin" | "queue" | "month" | "employer";
type State = "approved" | "denied" | "evidence" | "decided" | "open";

export interface ListAsk {
  kinds: Kind[];
  forms: string[];
  states: State[];
  search: string[];
  sort: ListSort;
  /** True when any word narrows the list (a kind, a form, a status or a search). */
  filtered: boolean;
  /** The words as sent, lower-cased and cut, to say back. */
  words: string;
}

const KIND_WORDS = new Map<string, Kind>([
  ["case", "case"],
  ["cases", "case"],
  ["dol", "case"],
  ["perm", "perm"],
  ["perms", "perm"],
  ["pwd", "pwd"],
  ["wage", "pwd"],
  ["wages", "pwd"],
  ["lca", "lca"],
  ["lcas", "lca"],
  ["h-2", "seasonal"],
  ["h2", "seasonal"],
  ["h-2a", "seasonal"],
  ["h2a", "seasonal"],
  ["h-2b", "seasonal"],
  ["h2b", "seasonal"],
  ["seasonal", "seasonal"],
  ["cw-1", "seasonal"],
  ["h-1b", "h1b"],
  ["h1b", "h1b"],
  ["receipt", "receipt"],
  ["receipts", "receipt"],
  ["uscis", "receipt"],
  ["block", "block"],
  ["blocks", "block"],
  ["bulletin", "bulletin"],
  ["bulletins", "bulletin"],
  ["line", "bulletin"],
  ["lines", "bulletin"],
  ["queue", "queue"],
  ["queues", "queue"],
  ["month", "month"],
  ["months", "month"],
  ["employer", "employer"],
  ["employers", "employer"],
]);

const STATE_WORDS = new Map<string, State>([
  ["approved", "approved"],
  ["approval", "approved"],
  ["certified", "approved"],
  ["granted", "approved"],
  ["denied", "denied"],
  ["denial", "denied"],
  ["refused", "denied"],
  ["rfe", "evidence"],
  ["rfi", "evidence"],
  ["rfes", "evidence"],
  ["rfis", "evidence"],
  ["decided", "decided"],
  ["final", "decided"],
  ["done", "decided"],
  ["pending", "open"],
  ["open", "open"],
  ["waiting", "open"],
]);

const SORT_WORDS = new Map<string, ListSort>([
  ["newest", "newest"],
  ["latest", "newest"],
  ["recent", "newest"],
  ["oldest", "followed"],
  ["number", "number"],
  ["numbers", "number"],
  ["a-z", "number"],
  ["az", "number"],
  ["abc", "number"],
]);

/** Words that ask for nothing ("show me all", "newest first", "wage requests"). */
const FILLER = new Set(["all", "everything", "alerts", "alert", "show", "me", "my", "the", "and", "or", "with", "by", "first", "sort", "sorted", "only", "that", "are", "is", "request", "requests"]);

/** Words a reply says back, at most this long. */
const WORDS_SHOWN = 60;

/** Lower-case letters and digits only, so "EAC-35" finds "EAC3512345678" and "EB-2 India" finds "eb2india". */
const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** What /list's words ask for. Every word is read as one thing; a word that's nothing else is searched for. */
export function readListAsk(text: string): ListAsk {
  const plain = (typeof text === "string" ? text : "").slice(0, 200).trim().toLowerCase().replace(/\s+/g, " ");
  const ask: ListAsk = { kinds: [], forms: [], states: [], search: [], sort: "followed", filtered: false, words: plain.slice(0, WORDS_SHOWN) };
  const words = plain ? plain.split(" ") : [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i]!;
    // A form named in two words ("work permit", "advance parole", "I 485").
    const two = i + 1 < words.length ? formOfWords(`${w} ${words[i + 1]}`) : null;
    if (two && !KIND_WORDS.has(w)) {
      ask.forms.push(two);
      i++;
      continue;
    }
    const kind = KIND_WORDS.get(w);
    if (kind) {
      ask.kinds.push(kind);
      continue;
    }
    const form = formOfWords(w);
    if (form) {
      ask.forms.push(form);
      continue;
    }
    const state = STATE_WORDS.get(w);
    if (state) {
      ask.states.push(state);
      continue;
    }
    const sort = SORT_WORDS.get(w);
    if (sort) {
      ask.sort = sort;
      continue;
    }
    if (FILLER.has(w)) continue;
    const found = squash(w);
    if (found) ask.search.push(found);
  }
  ask.filtered = ask.kinds.length + ask.forms.length + ask.states.length + ask.search.length > 0;
  return ask;
}

const programOfCase = (f: ChatFollow): FlagProgram | null =>
  f.target.kind === "case" && f.target.caseNumber ? programOf(f.target.caseNumber) : null;

function isKind(f: ChatFollow, kind: Kind): boolean {
  const t = f.target;
  switch (kind) {
    case "case":
    case "receipt":
    case "block":
    case "bulletin":
    case "queue":
    case "month":
    case "employer":
      return t.kind === kind;
    case "h1b":
      return programOfCase(f) === "lca" || (t.kind === "receipt" && f.form === "I-129");
    default:
      return programOfCase(f) === kind;
  }
}

/** A receipt follow's form, or a block's or a filing month's: the form whose cases it watches. */
const formOf = (f: ChatFollow): string | null =>
  f.target.kind === "receipt" ? (f.form ?? null) : f.target.kind === "block" || f.target.kind === "month" ? (f.target.form ?? null) : null;

const DENIED_GROUPS = new Set(["denied", "rejected", "revoked"]);

function isState(f: ChatFollow, state: State): boolean {
  if (!f.status) return false;
  if (f.target.kind === "receipt") {
    const group = f.group ?? undefined;
    if (state === "approved") return group === "approved";
    const final = isFinalStatus(group, f.status);
    if (state === "denied") return final && group !== undefined && DENIED_GROUPS.has(group);
    if (state === "evidence") return group === "rfe" || isIntentNotice(f.status);
    return state === "decided" ? final : !final;
  }
  const program = programOfCase(f);
  if (!program) return false;
  const status = canonicalStatus(f.status);
  const approved = isProgramApproval(program, status);
  const denied = status.includes("DENIED");
  if (state === "approved") return approved;
  if (state === "denied") return denied;
  if (state === "evidence") return /\bRFI\b|AUDIT/.test(status);
  const decided = f.decided === true || approved || denied;
  return state === "decided" ? decided : !decided;
}

/** Everything a follow can be found by: its number, its line or name, its form and its status. */
function haystack(f: ChatFollow): string {
  const t = f.target;
  return squash([followLine(t), t.caseNumber, t.receipt, t.block, t.employer, t.employerName, formOf(f), f.status].filter(Boolean).join(" "));
}

/** The key a follow sorts under A to Z: its number, its line or its name. */
function sortKey(f: ChatFollow): string {
  const t = f.target;
  const key = t.caseNumber ?? t.receipt ?? t.block ?? (t.kind === "queue" ? `${t.queue ?? ""} ${t.filingMonth ?? ""}` : t.kind === "employer" ? (t.employerName ?? t.employer) : followLine(t));
  return (key ?? "").toUpperCase();
}

/** The follows the words keep, in the order they ask for. */
export function chooseFollows(all: readonly ChatFollow[], ask: ListAsk): ChatFollow[] {
  const kept = all.filter(
    (f) =>
      (ask.kinds.length + ask.forms.length === 0 || ask.kinds.some((k) => isKind(f, k)) || ask.forms.some((form) => formOf(f) === form)) &&
      (ask.states.length === 0 || ask.states.some((s) => isState(f, s))) &&
      ask.search.every((word) => haystack(f).includes(word)),
  );
  if (ask.sort === "newest") {
    return [...kept].sort((a, b) => (b.movedAt ?? 0) - (a.movedAt ?? 0) || b.createdAt - a.createdAt);
  }
  if (ask.sort === "number") return [...kept].sort((a, b) => (sortKey(a) < sortKey(b) ? -1 : sortKey(a) > sortKey(b) ? 1 : 0));
  return [...kept].sort((a, b) => a.createdAt - b.createdAt);
}

/**
 * The open follows /stop's words name: the one whose number or line it is (`target`, read the way a follow's text is),
 * else every one the words find as /list would. Words that narrow nothing (a sort, "all") name none, so a stray word
 * never stops everything.
 */
export function pickToStop(target: TelegramTarget | null, text: string, all: readonly ChatFollow[]): ChatFollow[] {
  if (target) {
    const exact = all.filter((f) => sameTarget(f.target, target));
    if (exact.length > 0) return exact;
  }
  const ask = readListAsk(text);
  return ask.filtered ? chooseFollows(all, ask) : [];
}
