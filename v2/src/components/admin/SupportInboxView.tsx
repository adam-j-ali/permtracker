"use client";

/**
 * The mail to our addresses and the contact form, as a screen: the threads in five folders on the left (the whole
 * screen on a phone), one thread's messages on the right (with Back on a phone).
 *
 * Delete, Spam and Not spam stand on every row, on the bar over the list for the picked ones, and on the open thread:
 * one list of them, `ACTS`. Delete and Spam only move mail to Deleted and offer Undo; Delete for good asks first.
 *
 * A message is shown as text and nothing else: never its HTML, and a link in it isn't a link. Senders' names,
 * addresses and words are marked for the screen-sharing mask.
 */

import { useState, type ReactNode } from "react";
import { ArrowSquareOutIcon, ArrowUUpLeftIcon, CheckCircleIcon, EnvelopeOpenIcon, ProhibitIcon, TrashIcon, type Icon } from "@phosphor-icons/react";

import { ConfirmDeleteDialog } from "@/components/cases/detail/ConfirmDeleteDialog";
import { ClosesWithTab, useLeaveTab } from "@/components/cases/detail/UnsavedEdits";
import { Button, type ButtonProps } from "@/components/ui/button";
import { choiceVariants } from "@/components/ui/choice";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Pager } from "@/components/ui/pager";
import { RowsPerPage, type ListSize } from "@/components/ui/pagination";
import { useFocusNext } from "@/components/ui/use-focus-next";
import { copiesInWords, inboxHref, type Folder, type MailAct, type Message, type ThreadRow } from "@/lib/admin/supportInbox";
import { FIELD_BOX } from "@/lib/fieldBox";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { plainError } from "@/lib/caseWriteErrors";
import { SEARCH_TEXT_MAX } from "@/lib/search/limits";
import { toast } from "@/lib/toast";
import { UNDO_MS } from "@/lib/undoToast";
import { cn } from "@/lib/utils";

/** The mail buttons that wait on the server, with the admin's pending spinner. */
const ACT = { type: "button", variant: "outline", className: "min-h-11" } as const;

const BTN =
  "inline-flex min-h-11 items-center justify-center border-2 border-border bg-card px-3 text-sm font-bold shadow-hard-sm focus-visible:outline-2 focus-visible:outline-primary disabled:text-muted-foreground";

const FOLDERS: { id: Folder; label: string }[] = [
  { id: "open", label: "Open" },
  { id: "answered", label: "Answered" },
  { id: "held", label: "Held" },
  { id: "all", label: "All" },
  { id: "trash", label: "Deleted" },
];

/** Each action's button, what a row says while it's under way, and what's said once `n` are done. */
const ACTS: Record<MailAct, { label: string; icon: Icon; doing: string; done: (n: number) => string; undo?: true }> = {
  release: { label: "Not spam", icon: CheckCircleIcon, doing: "Sending to your inbox", done: (n) => `${mails(n)} on the way to your inbox` },
  spam: { label: "Spam", icon: ProhibitIcon, doing: "Marking as spam", done: (n) => `${mails(n)} marked as spam. New mail from ${n === 1 ? "this sender" : "these senders"} is held.`, undo: true },
  delete: { label: "Delete", icon: TrashIcon, doing: "Deleting", done: (n) => `${mails(n)} deleted`, undo: true },
  restore: { label: "Put back", icon: ArrowUUpLeftIcon, doing: "Putting back", done: (n) => `${mails(n)} put back` },
  purge: { label: "Delete for good", icon: TrashIcon, doing: "Deleting for good", done: (n) => `${mails(n)} deleted for good` },
};
const mails = (n: number): string => `${n} ${n === 1 ? "conversation" : "conversations"}`;

/** What can be done to a conversation, by where it stands. */
const actsFor = (at: { held: boolean; deleted: boolean }): MailAct[] =>
  at.deleted ? ["restore", "purge"] : at.held ? ["release", "spam", "delete"] : ["spam", "delete"];

const when = (ms: number) =>
  new Date(ms).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" });

export interface SupportInboxViewProps {
  folder: Folder;
  onFolder: (folder: Folder) => void;
  q: string;
  onSearch: (q: string) => void;
  /** Undefined while the page of threads is on its way. */
  rows: ThreadRow[] | undefined;
  unread: number;
  page: number;
  hasPrevious: boolean;
  hasNext: boolean;
  onPrevious: () => void;
  onNext: () => void;
  openKey: string | null;
  /** The open thread's row, kept while it moves out of the folder (read, released). */
  openRow: ThreadRow | null;
  onOpen: (row: ThreadRow | null) => void;
  /** Undefined while loading, null when the thread is gone. */
  messages: Message[] | null | undefined;
  onSetRead: (keys: string[], read: boolean) => Promise<unknown>;
  onAllRead: () => Promise<unknown>;
  onAct: (keys: string[], what: MailAct) => Promise<unknown>;
  /** Mail waiting in Held. */
  heldCount?: number;
  size: Pick<ListSize, "size" | "setSize" | "options">;
  /** Why the spam filter held a message, by its id. */
  why?: Record<string, string>;
  /** The reply box for the open thread, told the id of their newest message. */
  reply?: (key: string, newestIn: string | null) => ReactNode;
}

export function SupportInboxView(p: SupportInboxViewProps) {
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [term, setTerm] = useState(p.q);
  const focusNext = useFocusNext();
  // Words typed in the reply box are asked about before anything closes the thread.
  const leave = useLeaveTab();
  const open = p.openKey !== null;
  const rows = p.rows ?? [];
  // Picks belong to the rows in front of the reader: one that left the list isn't acted on unseen.
  const shown = rows.filter((r) => picked.has(r.key)).map((r) => r.key);
  const standing = { held: p.folder === "held", deleted: p.folder === "trash" };
  // Rows an action is under way on, with the action; what "Delete for good" is asking about.
  const [going, setGoing] = useState<Readonly<Record<string, MailAct>>>({});
  const [asking, setAsking] = useState<string[] | null>(null);
  const [erasing, setErasing] = useState(false);
  const { onAct } = p;

  const act = async (keys: string[], what: MailAct) => {
    setGoing((g) => ({ ...g, ...Object.fromEntries(keys.map((k) => [k, what])) }));
    let failed = false;
    try {
      await onAct(keys, what);
    } catch (e) {
      failed = true;
      toast.error(plainError(e, "That didn't go through. Try again."));
    }
    // A released message leaves Held once it's sent, a moment later: its row goes on saying so until then.
    if (failed || what !== "release") setGoing((g) => Object.fromEntries(Object.entries(g).filter(([k]) => !keys.includes(k))));
    if (failed) return;
    setPicked(new Set());
    const { done, undo } = ACTS[what];
    toast.success(done(keys.length), undo ? { duration: UNDO_MS, action: { label: "Undo", onClick: () => void act(keys, "restore") } } : undefined);
  };
  /** Runs an action, or asks first when it can't be undone. Focus goes to the next row's same button, so a list is worked through from the keyboard. */
  const start = (keys: string[], what: MailAct) => {
    if (what === "purge") return setAsking(keys);
    const at = rows.findIndex((r) => r.key === keys[0]);
    const next = keys.length === 1 ? (rows[at + 1] ?? rows[at - 1]) : undefined;
    focusNext(() => (next ? document.getElementById(actId(what, next.key)) : null) ?? document.getElementById("mail-title"));
    void act(keys, what);
  };
  const goTo = (folder: Folder) => {
    setGoing({});
    p.onFolder(folder);
  };
  const erase = async () => {
    if (!asking) return;
    setErasing(true);
    await act(asking, "purge");
    if (p.openKey && asking.includes(p.openKey)) p.onOpen(null);
    setErasing(false);
    setAsking(null);
  };

  const toggle = (key: string) => {
    const next = new Set(picked);
    if (!next.delete(key)) next.add(key);
    setPicked(next);
  };
  const marking = useAct();
  const mark = (read: boolean) =>
    marking.run(
      read ? "read" : "unread",
      async () => {
        await p.onSetRead(shown, read);
        setPicked(new Set());
      },
      "",
      () => null,
    );
  const openThread = (row: ThreadRow) => {
    const go = () => {
      p.onOpen(row);
      if (row.unread) void p.onSetRead([row.key], true);
      focusNext(() => document.getElementById("mail-thread-title"));
    };
    if (row.key === p.openKey) go();
    else leave(go);
  };
  const back = () =>
    leave(() => {
      const key = p.openKey;
      focusNext(() => (key ? document.getElementById(`mail-row-${key}`) : null));
      p.onOpen(null);
    });

  return (
    <section aria-labelledby="mail-title" className="space-y-4">
      <div>
        <h2 id="mail-title" tabIndex={-1} className={SECTION_TITLE}>
          Mail
        </h2>{" "}
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          {p.folder === "trash"
            ? "Deleted mail stays here until you put it back or delete it for good. Held mail still goes 30 days after it was held."
            : "Mail to our addresses and the contact form. Held mail never reached your inbox, and it's deleted 30 days after it was held."}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Folders">
        {FOLDERS.map((f) => (
          <button key={f.id} type="button" aria-pressed={p.folder === f.id} className={choiceVariants({ on: p.folder === f.id })} onClick={() => (f.id === p.folder ? undefined : leave(() => goTo(f.id)))}>
            {f.id === "held" && p.heldCount ? `Held (${p.heldCount})` : f.label}
          </button>
        ))}{" "}
        <span className="text-sm font-bold" role="status">
          {p.unread > 0 ? `${p.unread >= 100 ? "99+" : p.unread} unread` : null}
        </span>
      </div>
      <form
        role="search"
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          leave(() => p.onSearch(term.trim()));
        }}
      >
        <input
          maxLength={SEARCH_TEXT_MAX}
          type="search"
          autoComplete="off"
          aria-label="Search mail"
          placeholder="Name, address or words"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          className={cn(FIELD_BOX, "w-full min-w-0 max-w-md")}
        />{" "}
        <button type="submit" className={BTN}>
          Search
        </button>
      </form>
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)] [&>*]:min-w-0">
        <div className={cn(open && "max-lg:hidden")}>
          {rows.length > 0 ? (
            <div className="sticky top-16 z-10 mb-3 flex flex-wrap items-center gap-2 bg-background py-1 lg:static">
              <label className="flex min-h-11 cursor-pointer items-center gap-2 pl-3 pr-1 text-sm font-bold">
                <input
                  type="checkbox"
                  className="size-5 accent-primary"
                  checked={shown.length === rows.length}
                  ref={(el) => {
                    if (el) el.indeterminate = shown.length > 0 && shown.length < rows.length;
                  }}
                  onChange={() => setPicked(shown.length === rows.length ? new Set() : new Set(rows.map((r) => r.key)))}
                />
                <span role="status">{shown.length > 0 ? `${shown.length} picked` : `Pick all ${rows.length}`}</span>
              </label>{" "}
              {shown.length > 0 ? (
                <>
                  {actsFor(standing).map((what) => (
                    <ActButton key={what} what={what} wordOnly variant="outline" busy={shown.some((k) => going[k])} onClick={() => start(shown, what)} />
                  ))}{" "}
                  {standing.held || standing.deleted ? null : (
                    <>
                      <Button {...ACT} loading={marking.busy === "read"} disabled={marking.busy !== ""} onClick={() => mark(true)}>
                        Mark read
                      </Button>{" "}
                      <Button {...ACT} loading={marking.busy === "unread"} disabled={marking.busy !== ""} onClick={() => mark(false)}>
                        Mark unread
                      </Button>
                    </>
                  )}
                </>
              ) : p.unread > 0 && !standing.held && !standing.deleted ? (
                <Button {...ACT} loading={marking.busy === "all"} onClick={() => marking.run("all", p.onAllRead, "", () => null)}>
                  Mark all read
                </Button>
              ) : null}
            </div>
          ) : null}
          <Said id="mail-said-marking" done={marking.done} error={marking.error} />{" "}
          {p.rows === undefined ? (
            <Skeleton className="h-64" />
          ) : p.rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">{p.q ? "No mail matches that search." : "No mail in this folder."}</p>
          ) : (
            <ul className="border-2 border-border bg-card lg:max-h-[70vh] lg:overflow-y-auto">
              {p.rows.map((r) => (
                <li key={r.key} className={cn("flex border-b border-border last:border-b-0", p.openKey === r.key || picked.has(r.key) ? "bg-tint" : "hover:bg-muted")}>
                  <label className="flex min-h-11 min-w-11 shrink-0 cursor-pointer items-start justify-center pt-4">
                    <input type="checkbox" className="size-5 accent-primary" checked={picked.has(r.key)} onChange={() => toggle(r.key)} />
                    <span className="sr-only" data-private="">
                      Pick the mail from {r.name ?? r.address}
                    </span>
                  </label>{" "}
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      id={`mail-row-${r.key}`}
                      aria-current={p.openKey === r.key ? "true" : undefined}
                      onClick={() => openThread(r)}
                      className={cn("min-h-11 w-full pt-3 pr-3 text-left text-sm focus-visible:outline-2 focus-visible:outline-primary", r.unread && "font-bold")}
                    >
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="min-w-0 break-words" data-private="">
                          {r.name ?? r.address}
                        </span>{" "}
                        <span className="shrink-0 text-muted-foreground">{when(r.at)}</span>
                      </span>{" "}
                      <span className="mt-1 line-clamp-2 break-words" data-private="">
                        {r.subject}
                      </span>{" "}
                      <span className="mt-1 line-clamp-2 break-words font-normal text-muted-foreground" data-private="">
                        {r.snippet}
                      </span>{" "}
                      <span className="mt-1 flex flex-wrap items-center gap-x-3 font-normal">
                        {r.unread ? <span className="border-2 border-foreground px-1 text-sm font-bold">New</span> : null}{" "}
                        {r.held && !standing.held ? <span>Held</span> : null} {r.replied ? <span>Answered</span> : null}{" "}
                        {r.count > 1 ? <span>{r.count} messages</span> : null}
                      </span>{" "}
                      {p.why?.[r.newest] ? (
                        <span className="mt-1 block break-words font-normal" data-private="">
                          Why it was held: {p.why[r.newest]}
                        </span>
                      ) : null}
                    </button>{" "}
                    {going[r.key] ? (
                      <p className="flex min-h-11 items-center gap-2 pb-1 text-sm font-bold md:pointer-fine:min-h-8" role="status">
                        <Spinner className="size-4" /> {ACTS[going[r.key]!].doing}
                      </p>
                    ) : (
                      <div className="-ml-2 flex flex-wrap pb-1">
                        {actsFor(r).map((what) => (
                          <ActButton key={what} id={actId(what, r.key)} what={what} variant="ghost" size="xs" of={r} onClick={() => start([r.key], what)} />
                        ))}
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
          <Pager
            id="mail-pager"
            noun="thread"
            previousLabel="Newer"
            nextLabel="Older"
            buttonClassName={BTN}
            page={p.page}
            hasPrevious={p.hasPrevious}
            hasNext={p.hasNext}
            loading={p.rows === undefined}
            onPrevious={p.onPrevious}
            onNext={p.onNext}
          >
            <RowsPerPage list={p.size} className="mt-3" />
          </Pager>
        </div>
        <div className={cn(!open && "max-lg:hidden")}>
          {p.openKey === null ? (
            <div className="flex min-h-64 flex-col items-center justify-center gap-3 border-2 border-border bg-tint p-8 text-center">
              <EnvelopeOpenIcon aria-hidden="true" weight="duotone" className="size-12 text-primary-text" />{" "}
              <p className="font-heading text-lg font-bold">Pick a message to read it</p>
            </div>
          ) : (
            <Thread
              key={p.openKey}
              row={p.openRow}
              threadKey={p.openKey}
              messages={p.messages}
              back={back}
              onSetRead={p.onSetRead}
              doing={going[p.openKey]}
              onStart={(what) => {
                const key = p.openKey!;
                if (what === "purge") return start([key], what);
                leave(() => {
                  p.onOpen(null);
                  start([key], what);
                });
              }}
              reply={p.reply}
              why={p.why}
            />
          )}
        </div>
      </div>
      <ConfirmDeleteDialog
        open={asking !== null}
        what="conversation"
        count={asking?.length}
        deleting={erasing}
        onKeep={() => setAsking(null)}
        onDelete={() => void erase()}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          document.getElementById("mail-title")?.focus();
        }}
      />
    </section>
  );
}

const actId = (what: MailAct, key: string): string => `mail-${what}-${key}`;

/** One action's button: on a row it's named for the row's sender too; over the list it's the word alone, so the bar stays on one line. */
function ActButton({ what, of, busy, wordOnly, ...props }: { what: MailAct; of?: ThreadRow; busy?: boolean; wordOnly?: boolean } & Pick<ButtonProps, "id" | "variant" | "size" | "onClick">) {
  const { label, icon: ActIcon } = ACTS[what];
  return (
    <Button type="button" disabled={busy} {...props}>
      {wordOnly ? null : <ActIcon aria-hidden="true" weight="bold" />} {label}
      {of ? (
        <span className="sr-only" data-private="">
          {" "}
          the mail from {of.name ?? of.address}
        </span>
      ) : null}
    </Button>
  );
}

function Thread({
  row,
  threadKey,
  messages,
  back,
  onSetRead,
  doing,
  onStart,
  reply,
  why,
}: Pick<SupportInboxViewProps, "messages" | "onSetRead" | "reply" | "why"> & {
  row: ThreadRow | null;
  doing: MailAct | undefined;
  onStart: (what: MailAct) => void;
  threadKey: string;
  back: () => void;
}) {
  const ordered = [...(messages ?? [])].sort((a, b) => a.at - b.at);
  const newestIn = ordered.filter((m) => m.way === "in").at(-1);
  const unreading = useAct();
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={cn(BTN, "lg:hidden")} onClick={back}>
          Back
        </button>{" "}
        {row ? actsFor(row).map((what) => <ActButton key={what} what={what} variant="outline" busy={doing !== undefined} onClick={() => onStart(what)} />) : null}{" "}
        {row?.held || row?.deleted ? null : (
          <Button {...ACT} loading={unreading.busy !== ""} onClick={() => unreading.run("unread", () => onSetRead([threadKey], false), "", () => null)}>
            Mark unread
          </Button>
        )}
      </div>{" "}
      <Said id="mail-said-unread" done={unreading.done} error={unreading.error} />
      <h3 id="mail-thread-title" tabIndex={-1} className="break-words font-heading text-lg font-bold" data-private="">
        {row?.subject ?? ordered[0]?.subject ?? "Message"}
      </h3>
      {messages === undefined ? (
        <Skeleton className="h-48" />
      ) : messages === null ? (
        <p className="text-sm">This mail isn&apos;t here anymore.</p>
      ) : (
        <ol className="space-y-4">
          {ordered.map((m) => (
            <li key={m.id} className={cn("border-2 border-border p-4", m.way === "out" ? "bg-tint" : "bg-card")}>
              <p className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                <span className="border-2 border-foreground px-1 font-bold">{m.way === "out" ? "From us" : "From them"}</span>{" "}
                <span className="text-muted-foreground">{when(m.at)}</span>
              </p>{" "}
              <p className="mt-2 break-words text-sm" data-private="">
                <span className="font-bold">{m.name ?? m.address}</span> {m.name ? m.address : null}
              </p>{" "}
              <p className="break-words text-sm text-muted-foreground" data-private="">
                To {m.to}
                {copiesInWords(m.cc, m.bcc)}
              </p>{" "}
              <p className="mt-3 whitespace-pre-wrap break-words text-base" data-private="">
                {m.text}
              </p>
              {m.original ? (
                <a href={inboxHref(m.original)} target="_blank" rel="noopener noreferrer" className="link mt-3 flex min-h-11 w-fit items-center gap-2 text-sm font-bold">
                  Open the original in Gmail, with any files
                  <ArrowSquareOutIcon aria-hidden="true" className="size-4 shrink-0" />
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              ) : null}
              {why?.[m.id] ? (
                <p className="mt-3 break-words text-sm" data-private="">
                  <span className="font-bold">Why it was held:</span> {why[m.id]}
                </p>
              ) : null}
            </li>
          ))}
        </ol>
      )}
      {reply ? <ClosesWithTab>{reply(threadKey, newestIn?.id ?? null)}</ClosesWithTab> : null}
    </div>
  );
}

function useAct() {
  // The name of the action under way, so only its button spins; "" when none is.
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const focusNext = useFocusNext();
  const run = async (name: string, fn: () => Promise<unknown>, said: string, status: () => HTMLElement | null) => {
    setBusy(name);
    setError("");
    try {
      await fn();
      focusNext(status);
      setDone(said);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy("");
    }
  };
  return { busy, error, done, run };
}

function Said({ id, done, error }: { id: string; done: string; error: string }) {
  return (
    <>
      {done ? (
        <p id={id} tabIndex={-1} role="status" className="mt-3 text-sm font-bold">
          {done}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="mt-2 text-sm font-bold text-destructive">
          {error}
        </p>
      ) : null}
    </>
  );
}
