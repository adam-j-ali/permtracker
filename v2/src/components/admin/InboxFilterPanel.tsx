"use client";

/**
 * The spam filter on mail to our addresses and the contact form
 * (convex/inboundFilter.ts). Held mail first, with why it was held: "Not spam"
 * sends it to the owner's inbox now and lets that sender through from then on;
 * "Delete" removes it. Held mail is deleted by itself 30 days after it was held.
 * Below, the newest mail that got through, each with "Spam", which holds that
 * sender's mail from then on.
 *
 * A row the owner has acted on stays where it stood for the rest of the visit, saying what happened. Were it to leave
 * the list, the row under it would slide up beneath the same thumb, and a second tap would let that one through too.
 *
 * SECURITY: the rows carry senders' addresses and words; admin page only.
 */

import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useRef, useState } from "react";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { Skeleton } from "@/components/ui/skeleton";

import { useFocusNext } from "@/components/ui/use-focus-next";
import { PagedList } from "@/components/ui/paged-list";
import { SECTION_TITLE } from "@/lib/pageTitle";

export type InboxFilterData = FunctionReturnType<typeof api.inboundFilter.forAdmin>;
type Row = InboxFilterData["held"][number];

const BTN =
  "inline-flex min-h-[44px] items-center border-2 border-border px-3 text-sm font-bold transition-transform focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 disabled:text-muted-foreground motion-reduce:transition-none shadow-hard-sm motion-safe:hover:-translate-y-0.5";

function when(ms: number | undefined): string {
  if (!ms) return "";
  return new Date(ms).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/New_York",
  });
}

function useAct() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
}

function Sender({ r }: { r: Row }) {
  return (
    <span className="min-w-0 break-words">
      <span className="font-bold">{r.fromName || r.fromEmail}</span>{" "}
      {r.fromName ? <span className="text-muted-foreground">{r.fromEmail}</span> : null}
    </span>
  );
}

/**
 * The held list as shown: the mail still held, and the rows acted on this visit, each where it stood. Both lists are
 * newest first by the time the message arrived, which is the order the server gives.
 */
export function heldRowsToShow(held: readonly Row[], settled: readonly Row[]): Row[] {
  const still = new Set(held.map((r) => r.id));
  return [...held, ...settled.filter((r) => !still.has(r.id))].sort((a, b) => b.receivedAt - a.receivedAt);
}

function HeldRow({ r, onSettled }: { r: Row; onSettled: (row: Row) => void }) {
  const release = useMutation(api.inboundFilter.release);
  const remove = useMutation(api.inboundFilter.deleteHeld);
  const { busy, error, run } = useAct();
  // Held mail is the only copy, so Delete asks for a second press; once Not spam has sent it on, nothing more is offered.
  const [sure, setSure] = useState(false);
  const [released, setReleased] = useState(false);
  const [deleted, setDeleted] = useState(false);
  // Each press swaps buttons; focus moves to what replaced the pressed one, never to the page.
  const focusNext = useFocusNext();
  const keepRef = useRef<HTMLButtonElement>(null);
  const deleteRef = useRef<HTMLButtonElement>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const id = r.id as Id<"supportEmails">;
  return (
    <li className="border-2 border-border bg-card p-4 shadow-hard-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
        <Sender r={r} />{" "}
        <span className="text-muted-foreground">
          to {r.toEmail}, held {when(r.heldAt ?? r.receivedAt)}
        </span>
      </div>{" "}
      <p className="mt-2 break-words font-heading text-base font-bold">{r.subject}</p>{" "}
      {r.snippet ? <p className="mt-1 break-words text-sm text-muted-foreground">{r.snippet}</p> : null}{" "}
      {r.reasons.length > 0 ? (
        <p className="mt-2 text-sm">
          <span className="font-bold">Why it was held:</span> {r.reasons.join("; ")}
          {typeof r.score === "number" ? ` (score ${r.score})` : ""}
        </p>
      ) : null}
      {released || deleted ? (
        <p ref={statusRef} tabIndex={-1} role="status" className="mt-3 text-sm font-bold focus-visible:outline-2 focus-visible:outline-primary">
          {released ? "Sending to your inbox" : "Deleted"}
        </p>
      ) : (
        <div className="mt-3 flex flex-wrap gap-3">
          <button
            type="button"
            className={BTN}
            disabled={busy}
            onClick={() =>
              run(async () => {
                await release({ id });
                onSettled(r);
                focusNext(() => statusRef.current);
                setReleased(true);
              })
            }
          >
            Not spam
          </button>{" "}
          {sure ? (
            <>
              <button
                type="button"
                className={`${BTN} bg-destructive text-destructive-foreground`}
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await remove({ id });
                    onSettled(r);
                    focusNext(() => statusRef.current);
                    setDeleted(true);
                  })
                }
              >
                Delete for good
              </button>{" "}
              <button
                ref={keepRef}
                type="button"
                className={BTN}
                disabled={busy}
                onClick={() => {
                  focusNext(() => deleteRef.current);
                  setSure(false);
                }}
              >
                Keep it
              </button>
            </>
          ) : (
            <button
              ref={deleteRef}
              type="button"
              className={BTN}
              disabled={busy}
              onClick={() => {
                focusNext(() => keepRef.current);
                setSure(true);
              }}
            >
              Delete
            </button>
          )}
        </div>
      )}
      {error ? (
        <p role="alert" className="mt-2 text-sm font-bold text-destructive">
          {error}
        </p>
      ) : null}
    </li>
  );
}

function RecentRow({ r }: { r: Row }) {
  const markSpam = useMutation(api.inboundFilter.markSpam);
  const { busy, error, run } = useAct();
  const [done, setDone] = useState(false);
  const id = r.id as Id<"supportEmails">;
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-3 last:border-b-0">
      <span className="min-w-0 flex-1 text-sm">
        <Sender r={r} />{" "}
        <span className="block break-words text-muted-foreground">
          {r.subject}, {when(r.receivedAt)}
        </span>
      </span>{" "}
      {done ? (
        <span className="text-sm font-bold">This sender is held from now on</span>
      ) : (
        <button
          type="button"
          className={BTN}
          disabled={busy}
          onClick={() =>
            run(async () => {
              await markSpam({ id });
              setDone(true);
            })
          }
        >
          Spam
        </button>
      )}
      {error ? (
        <p role="alert" className="w-full text-sm font-bold text-destructive">
          {error}
        </p>
      ) : null}
    </li>
  );
}

export function InboxFilterPanel({ data }: { data: InboxFilterData | undefined }) {
  if (!data) return <Skeleton className="h-64" />;
  return <Loaded data={data} />;
}

function Loaded({ data }: { data: InboxFilterData }) {
  // The rows acted on this visit: each keeps its place in the list after the server has let it go.
  const [settled, setSettled] = useState<Row[]>([]);
  const held = heldRowsToShow(data.held, settled);
  const waiting = data.held.filter((r) => !settled.some((s) => s.id === r.id)).length;
  return (
    <section aria-labelledby="inbox-filter" className="space-y-6">
      <div>
        <h2 id="inbox-filter" className={SECTION_TITLE}>
          Spam filter
        </h2>{" "}
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          Mail to our addresses and the contact form. Held mail never reached your inbox, and it&apos;s deleted 30 days
          after it was held.
        </p>
      </div>
      <div>
        <h3 className="font-heading text-lg font-bold">
          Held{waiting > 0 ? ` (${waiting})` : ""}
        </h3>{" "}
        {held.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">Nothing held.</p>
        ) : (
          <ul className="mt-3 space-y-4">
            {held.map((r) => (
              <HeldRow key={r.id} r={r} onSettled={(row) => setSettled((rows) => (rows.some((s) => s.id === row.id) ? rows : [...rows, row]))} />
            ))}
          </ul>
        )}
      </div>
      <div>
        <h3 className="font-heading text-lg font-bold">Let through lately</h3>{" "}
        {data.recent.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">No mail yet.</p>
        ) : (
          <PagedList listClassName="mt-2 border-2 border-border bg-card px-4" items={data.recent} noun="messages" label="Recent mail" render={(r) => (
              <RecentRow key={r.id} r={r} />
            )} />
        )}
      </div>
    </section>
  );
}
