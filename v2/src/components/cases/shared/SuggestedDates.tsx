"use client";

/**
 * A date that's missing from a shared case: the client suggests it on the case's page in their account, and the firm
 * adds it or doesn't at the top of its own page of the case (convex/suggestedDates.ts). Neither part is drawn while the
 * feature is off or there's nothing to show, or when the read fails: these sit on pages that matter more than they do,
 * and a site released before Convex asks for a function that isn't there yet, which a plain useQuery turns into a crash.
 */
import { useId, useRef, useState, type FormEvent, type RefObject } from "react";
import { useMutation, useQuery_experimental as useQueryState } from "convex/react";
import { CalendarPlusIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { inviterAtStart } from "@convex/lib/clientCaseLinks";
import { longDate } from "@convex/lib/months";
import { GREEN_CARD_FIELD_LABELS } from "@convex/lib/perm/greenCard";
import type { SuggestedDateField } from "@convex/lib/suggestedDateFields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { keepWhole } from "@/components/ui/keep-whole";
import { Label } from "@/components/ui/label";
import { caseWriteErrorMessage } from "@/lib/caseWriteErrors";
import { FIELD_BOX } from "@/lib/fieldBox";
import { toast } from "@/lib/toast";

const TRY_AGAIN = "That didn't save. Try again.";
const step = (field: SuggestedDateField) => GREEN_CARD_FIELD_LABELS[field];

/** The focus comes here when an answer takes away the button that was pressed. */
function Heading({ id, at, children }: { id: string; at: RefObject<HTMLHeadingElement | null>; children: string }) {
  return (
    <div className="detail-card-head">
      <h2 id={id} ref={at} tabIndex={-1} className="flex items-center gap-1.5 outline-none">
        <CalendarPlusIcon className="h-3.5 w-3.5" aria-hidden="true" />
        {children}
      </h2>
    </div>
  );
}

/** On a case shared with this account. */
export function SuggestADate({ linkId, sharedBy }: { linkId: Id<"clientCaseLinks">; sharedBy: string }) {
  const id = useId();
  const read = useQueryState({ query: api.suggestedDates.forClient, args: { linkId } });
  const data = read.status === "success" ? read.data : null;
  const suggest = useMutation(api.suggestedDates.suggest);
  const takeBack = useMutation(api.suggestedDates.takeBack);
  const heading = useRef<HTMLHeadingElement>(null);
  const [writing, setWriting] = useState(false);
  const [field, setField] = useState<SuggestedDateField | "">("");
  const [date, setDate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!data || (data.missing.length === 0 && data.mine.length === 0)) return null;

  const close = () => {
    setWriting(false);
    setField("");
    setDate("");
    setError(null);
    heading.current?.focus();
  };
  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!field) return setError("Pick the step first.");
    if (!date) return setError("Pick the full date: month, day and year.");
    setBusy(true);
    setError(null);
    try {
      const r = await suggest({ linkId, field, date });
      if (r.ok) {
        toast.success(`Sent to ${sharedBy}.`);
        close();
      } else setError(r.message);
    } catch {
      setError(TRY_AGAIN);
    } finally {
      setBusy(false);
    }
  };
  const remove = async (f: SuggestedDateField, refused: boolean) => {
    setBusy(true);
    try {
      await takeBack({ linkId, field: f });
      toast.success(refused ? "Removed." : "Taken back.");
      heading.current?.focus();
    } catch {
      toast.error(TRY_AGAIN);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="detail-card" aria-labelledby={`${id}-h`}>
      <Heading id={`${id}-h`} at={heading}>Know a date that&apos;s missing?</Heading>
      <div className="detail-card-body space-y-4">
        <p className="text-base text-muted-foreground [overflow-wrap:anywhere]">
          {keepWhole(`Suggest a date, and ${sharedBy} decides whether to add the date to the case.`)}
        </p>{" "}
        {data.mine.length > 0 ? (
          <ul aria-label="Dates you suggested" className="space-y-3">
            {data.mine.map((s) => (
              <li key={s.field} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t-2 border-border pt-3">
                <div className="min-w-0">
                  <p className="text-base font-semibold">{keepWhole(`${step(s.field)}: ${longDate(s.date)}`)}</p>{" "}
                  <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
                    {s.refused ? `${inviterAtStart(sharedBy)} didn't add this date. Ask them if you think the date is right.` : `Waiting for ${sharedBy}.`}
                  </p>
                </div>{" "}
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  disabled={busy}
                  aria-label={`${s.refused ? "Remove" : "Take the date back"}: ${step(s.field)}`}
                  onClick={() => void remove(s.field, s.refused)}
                >
                  {s.refused ? "Remove" : "Take the date back"}
                </Button>
              </li>
            ))}
          </ul>
        ) : null}{" "}
        {!writing ? (
          <Button type="button" variant="outline" className="min-h-11" onClick={() => setWriting(true)}>
            <CalendarPlusIcon aria-hidden="true" className="h-4 w-4" /> Suggest a date
          </Button>
        ) : (
          <form method="post" onSubmit={(e) => void send(e)} noValidate className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0">
              <div className="space-y-2">
                <Label htmlFor={`${id}-step`} className="text-base font-bold">Step</Label>{" "}
                <select
                  id={`${id}-step`}
                  value={field}
                  onChange={(e) => {
                    setField(e.target.value as SuggestedDateField | "");
                    setError(null);
                  }}
                  aria-invalid={error && !field ? true : undefined}
                  aria-describedby={error ? `${id}-error` : undefined}
                  className={`w-full ${FIELD_BOX} aria-invalid:border-destructive`}
                  // Opened by the reader's own press: the first box takes the focus.
                  autoFocus
                >
                  <option value="">Pick a step</option>
                  {data.missing.map((f) => (
                    <option key={f} value={f}>{step(f)}</option>
                  ))}
                </select>
              </div>{" "}
              <div className="space-y-2">
                <Label htmlFor={`${id}-date`} className="text-base font-bold">Date</Label>{" "}
                <Input
                  id={`${id}-date`}
                  type="date"
                  value={date}
                  onChange={(e) => {
                    setDate(e.target.value);
                    setError(null);
                  }}
                  aria-invalid={error && field ? true : undefined}
                  aria-describedby={error ? `${id}-error` : undefined}
                  className="min-h-11"
                />
              </div>
            </div>{" "}
            {error ? (
              <p id={`${id}-error`} role="alert" className="text-sm font-bold text-destructive">{error}</p>
            ) : null}{" "}
            <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
              {keepWhole(`Got a denial or a request for evidence? There's a separate deadline, so contact ${sharedBy} today instead.`)}
            </p>{" "}
            <div className="flex flex-wrap gap-2">
              <Button type="submit" className="min-h-11" disabled={busy} aria-busy={busy}>Send the date</Button>{" "}
              <Button type="button" variant="ghost" className="min-h-11" disabled={busy} onClick={close}>Cancel</Button>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}

/** On the case's own account's page: what each client suggested and hasn't been answered. */
export function DatesYourClientSuggested({ caseId }: { caseId: Id<"cases"> }) {
  const id = useId();
  const read = useQueryState({ query: api.suggestedDates.forFirm, args: { caseId } });
  const clients = read.status === "success" ? read.data : null;
  const answer = useMutation(api.suggestedDates.answer);
  const heading = useRef<HTMLHeadingElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ key: string; text: string } | null>(null);
  if (!clients || clients.length === 0) return null;
  const count = clients.reduce((n, c) => n + c.dates.length, 0);

  const reply = async (key: string, linkId: Id<"clientCaseLinks">, field: SuggestedDateField, date: string, add: boolean) => {
    setBusy(key);
    setError(null);
    try {
      const r = await answer({ linkId, field, date, add });
      if (r.ok) {
        toast.success(add ? `Added. ${step(field)}: ${longDate(date)}.` : "Not added. Your client sees that.");
        heading.current?.focus();
      } else setError({ key, text: r.message });
    } catch (e) {
      setError({ key, text: caseWriteErrorMessage(e, TRY_AGAIN) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="detail-card" aria-labelledby={`${id}-h`}>
      <Heading id={`${id}-h`} at={heading}>{count === 1 ? "Your client suggested a date" : `Your client suggested ${count} dates`}</Heading>
      <ul className="detail-card-body space-y-4">
        {clients.flatMap((c) =>
          c.dates.map((d) => {
            const key = `${c.linkId}-${d.field}`;
            return (
              <li key={key} className="space-y-2 border-t-2 border-border pt-4 first:border-t-0 first:pt-0">
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                  <div className="min-w-0">
                    <p className="text-base font-semibold">{keepWhole(`${step(d.field)}: ${longDate(d.date)}`)}</p>{" "}
                    {c.email ? (
                      <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
                        From <span data-private>{c.email}</span>
                      </p>
                    ) : null}
                  </div>{" "}
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" className="min-h-11" disabled={busy !== null} aria-busy={busy === key} aria-label={`Add this date: ${step(d.field)}`} onClick={() => void reply(key, c.linkId, d.field, d.date, true)}>
                      Add this date
                    </Button>{" "}
                    <Button type="button" variant="outline" className="min-h-11" disabled={busy !== null} aria-label={`Don't add this date: ${step(d.field)}`} onClick={() => void reply(key, c.linkId, d.field, d.date, false)}>
                      Don&apos;t add
                    </Button>
                  </div>
                </div>{" "}
                {error?.key === key ? <p role="alert" className="text-sm font-bold text-destructive">{error.text}</p> : null}
              </li>
            );
          }),
        )}
      </ul>
    </section>
  );
}
