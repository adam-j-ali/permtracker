"use client";

/**
 * What a law firm asks its client for on a shared case (convex/clientAsks.ts): the firm writes one line and picks a day
 * on its page of the case, and the client reads it on the shared case and ticks it. Neither part is drawn while the
 * feature is off or there's nothing to show, or when the read fails, as in ./SuggestedDates.tsx.
 */
import { useId, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery_experimental as useQueryState } from "convex/react";
import { CheckIcon, HandIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { ASK_WORDS_MAX, lastAskDay } from "@convex/lib/clientAsks";
import { inviterAtStart } from "@convex/lib/clientCaseLinks";
import { longDate } from "@convex/lib/months";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { keepWhole } from "@/components/ui/keep-whole";
import { Label } from "@/components/ui/label";
import { caseWriteErrorMessage } from "@/lib/caseWriteErrors";
import { easternDay } from "@/lib/time";
import { toast } from "@/lib/toast";

const TRY_AGAIN = "That didn't save. Try again.";

interface Ask {
  id: string;
  words: string;
  day: string;
  doneAt: number | null;
}

const byDay = (day: string) => `By ${longDate(day)}`;
const doneOn = (at: number) => `Done ${longDate(easternDay(at))}`;

function Words({ ask }: { ask: Ask }) {
  return (
    <>
      <p className="text-base font-semibold [overflow-wrap:anywhere]" data-private>{ask.words}</p>{" "}
      <p className="text-sm text-muted-foreground">
        {ask.doneAt === null ? null : <CheckIcon weight="bold" className="mr-1 inline-block size-4 align-[-3px] text-data-good-ink" aria-hidden="true" />}
        {byDay(ask.day)}
        {ask.doneAt === null ? "" : `. ${doneOn(ask.doneAt)}.`}
      </p>
    </>
  );
}

/** One client of the case: the line and the day, then what's been asked. */
function AskOne({ linkId, name, asks }: { linkId: Id<"clientCaseLinks">; name: string | null; asks: Ask[] }) {
  const id = useId();
  const ask = useMutation(api.clientAsks.ask);
  const takeBack = useMutation(api.clientAsks.takeBack);
  const words = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [day, setDay] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const today = easternDay();

  const send = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await ask({ linkId, words: text, day });
      if (r.ok) {
        toast.success("Asked. Your client's page shows the question now.");
        setText("");
        setDay("");
        words.current?.focus();
      } else setError(r.message);
    } catch (err) {
      setError(caseWriteErrorMessage(err, TRY_AGAIN));
    } finally {
      setBusy(false);
    }
  };
  const remove = async (askId: string) => {
    setBusy(true);
    try {
      await takeBack({ linkId, askId });
      toast.success("Removed.");
      words.current?.focus();
    } catch {
      toast.error(TRY_AGAIN);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4 border-t-2 border-border pt-4 first:border-t-0 first:pt-0">
      {name ? (
        <h3 className="text-base font-bold [overflow-wrap:anywhere]" data-private>{name}</h3>
      ) : null}{" "}
      <form method="post" onSubmit={(e) => void send(e)} noValidate className="space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_12rem] [&>*]:min-w-0">
          <div className="space-y-2">
            <Label htmlFor={`${id}-words`} className="text-base font-bold">What you need</Label>{" "}
            <Input
              ref={words}
              id={`${id}-words`}
              value={text}
              maxLength={ASK_WORDS_MAX}
              onChange={(e) => {
                setText(e.target.value);
                setError(null);
              }}
              aria-describedby={error ? `${id}-error` : undefined}
              className="min-h-11"
              data-private
            />
          </div>{" "}
          <div className="space-y-2">
            <Label htmlFor={`${id}-day`} className="text-base font-bold">By</Label>{" "}
            <Input
              id={`${id}-day`}
              type="date"
              value={day}
              min={today}
              max={lastAskDay(today)}
              onChange={(e) => {
                setDay(e.target.value);
                setError(null);
              }}
              aria-describedby={error ? `${id}-error` : undefined}
              className="min-h-11"
            />
          </div>
        </div>{" "}
        {error ? (
          <p id={`${id}-error`} role="alert" className="text-sm font-bold text-destructive">{error}</p>
        ) : null}{" "}
        <Button type="submit" variant="outline" className="min-h-11" disabled={busy} aria-busy={busy}>Ask</Button>
      </form>{" "}
      {asks.length > 0 ? (
        <ul aria-label="What you've asked for" className="space-y-3">
          {asks.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t-2 border-border pt-3">
              <div className="min-w-0">
                <Words ask={a} />
              </div>{" "}
              <Button type="button" variant="outline" className="min-h-11" disabled={busy} aria-label={`Remove: ${a.words}`} data-private onClick={() => void remove(a.id)}>
                Remove
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** On the firm's page of a case (the holder's and a colleague's). */
export function AskYourClient({ caseId }: { caseId: Id<"cases"> }) {
  const id = useId();
  const read = useQueryState({ query: api.clientAsks.forFirm, args: { caseId } });
  const clients = read.status === "success" ? read.data : null;
  if (!clients || clients.length === 0) return null;
  return (
    <section className="detail-card" aria-labelledby={`${id}-h`}>
      <div className="detail-card-head">
        <h2 id={`${id}-h`} className="flex items-center gap-1.5">
          <HandIcon className="h-3.5 w-3.5" aria-hidden="true" />
          Ask your client for something
        </h2>
      </div>
      <div className="detail-card-body space-y-4">
        {clients.map((c, i) => (
          <AskOne key={c.linkId} linkId={c.linkId} asks={c.asks} name={clients.length === 1 ? null : (c.email ?? `Client ${i + 1}`)} />
        ))}
      </div>
    </section>
  );
}

/** On a case shared with this account: what the firm asked for, ticked off as it's done. */
export function AsksForYou({ linkId, sharedBy }: { linkId: Id<"clientCaseLinks">; sharedBy: string }) {
  const id = useId();
  const read = useQueryState({ query: api.clientAsks.forClient, args: { linkId } });
  const asks = read.status === "success" ? read.data : null;
  const tick = useMutation(api.clientAsks.tick);
  const [busy, setBusy] = useState(false);
  if (!asks || asks.length === 0) return null;

  const set = async (askId: string, done: boolean) => {
    setBusy(true);
    try {
      await tick({ linkId, askId, done });
    } catch {
      toast.error(TRY_AGAIN);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="detail-card" aria-labelledby={`${id}-h`}>
      <div className="detail-card-head">
        <h2 id={`${id}-h`} className="flex items-center gap-1.5">
          <HandIcon className="h-3.5 w-3.5" aria-hidden="true" />
          {keepWhole(`${inviterAtStart(sharedBy)} asked you`)}
        </h2>
      </div>
      <ul className="detail-card-body space-y-3">
        {asks.map((a) => (
          <li key={a.id} className="border-t-2 border-border pt-3 first:border-t-0 first:pt-0">
            <label className="flex min-h-11 cursor-pointer items-start gap-4">
              <Checkbox checked={a.doneAt !== null} disabled={busy} onCheckedChange={(v) => void set(a.id, v === true)} className="mt-1" />{" "}
              <span className="min-w-0">
                <span className="block text-base font-semibold [overflow-wrap:anywhere]" data-private>{a.words}</span>{" "}
                <span className="block text-sm text-muted-foreground">
                  {byDay(a.day)}
                  {a.doneAt === null ? "" : `. ${doneOn(a.doneAt)}.`}
                </span>
              </span>
            </label>
          </li>
        ))}
      </ul>
    </section>
  );
}
