"use client";

/**
 * Reviews of the site waiting for the owner, and the decided ones (convex/siteReviews.ts). Approve shows a review
 * on /reviews and the homepage at once; decline keeps it off. Declining is for spam, abuse and reviews of something
 * else, never for stars (16 CFR 465.7(b)), and the panel says so beside the buttons. A decided review can be
 * switched either way.
 *
 * SECURITY: rows carry reviewers' addresses; admin page only.
 */

import { useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import type { FunctionReturnType } from "convex/server";
import { useRef, useState } from "react";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { DECLINE_NOTE_MAX } from "@convex/lib/siteReview";
import { choiceVariants } from "@/components/ui/choice";
import { keepRowFocus } from "@/components/ui/keep-row-focus";
import { useFocusNext } from "@/components/ui/use-focus-next";
import { PagedList } from "@/components/ui/paged-list";
import { Skeleton } from "@/components/ui/skeleton";
import { REVIEW_VIA_LABEL } from "@convex/lib/reviewSources";
import { CARD_TITLE } from "@/lib/pageTitle";

export type ReviewsData = FunctionReturnType<typeof api.siteReviews.listForAdmin>;
type Row = ReviewsData["waiting"][number];

const BTN =
  "inline-flex min-h-[44px] items-center border-2 border-border px-3 text-sm font-bold transition-transform focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 disabled:text-muted-foreground motion-reduce:transition-none shadow-hard-sm motion-safe:hover:-translate-y-0.5";

function when(ms: number | undefined): string {
  if (!ms) return "";
  return new Date(ms).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/New_York",
  });
}

/**
 * The reasons 16 CFR 465.7(b) allows for keeping a review off the site, in the owner's words: each applies the same
 * whatever the stars. "Other" asks for the owner's own words (up to DECLINE_NOTE_MAX characters).
 */
type Reason = "spam" | "abusive" | "personal" | "unrelated" | "duplicate" | "other";
const REASONS: { id: Reason; label: string }[] = [
  { id: "spam", label: "Spam or fake" },
  { id: "abusive", label: "Abusive or obscene" },
  { id: "personal", label: "Someone's personal details" },
  { id: "unrelated", label: "Not about PERM Tracker" },
  { id: "duplicate", label: "Duplicate (same person)" },
  { id: "other", label: "Other (say why)" },
];
const REASON_LABEL = Object.fromEntries(REASONS.map((x) => [x.id, x.label])) as Record<string, string>;

/** Where a review came from, after its date. An alert rating is stars only and shows as "Case alert reader". */
const SOURCE_NOTE: Record<Row["source"], string> = {
  site: "",
  senja: ", on Senja",
  alert: ", tapped in a case's alert email (stars only, shown as Case alert reader with the month)",
};

type Filter = "all" | "waiting" | "posted" | "declined";

/** "Welcome email 3, The app 1, not recorded 40": each review's ask, busiest first; reviews before Dec 9 2026 have none. */
function viaCounts(rows: Row[]): string | null {
  const counts = new Map<string, number>();
  for (const r of rows) {
    const label = r.via ? REVIEW_VIA_LABEL[r.via] : "not recorded";
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  if (!rows.some((r) => r.via)) return null;
  return [...counts].sort((a, b) => b[1] - a[1]).map(([label, n]) => `${label} ${n}`).join(", ");
}
const isPosted = (r: Row) => r.status === "approved" && !r.insider;

function ReviewCard({ r }: { r: Row }) {
  const [choosing, setChoosing] = useState(false);
  const [writing, setWriting] = useState(false);
  const [note, setNote] = useState("");
  const [deleting, setDeleting] = useState(false);
  const approve = useMutation(api.siteReviews.approve);
  const remove = useMutation(api.siteReviews.remove);
  const decline = useMutation(api.siteReviews.decline);
  const merge = useMutation(api.siteReviews.merge);
  const approveEdit = useMutation(api.siteReviews.approveEdit);
  const declineEdit = useMutation(api.siteReviews.declineEdit);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(e instanceof ConvexError ? String(e.data) : e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const id = r._id as Id<"siteReviews">;
  const shown = r.status === "approved" && !r.insider;
  // An action that takes the pressed button away keeps focus in the list; opening or closing a chooser moves it to
  // what replaced the button.
  const act = (pressed: HTMLElement, fn: () => Promise<unknown>) => {
    const back = keepRowFocus(pressed);
    void run(fn).then(back);
  };
  const focusNext = useFocusNext();
  const declineRef = useRef<HTMLButtonElement>(null);
  const deleteRef = useRef<HTMLButtonElement>(null);
  const keepRef = useRef<HTMLButtonElement>(null);
  const firstReasonRef = useRef<HTMLButtonElement>(null);
  return (
    <li data-row={r._id} className="border-2 border-border bg-card p-4 shadow-hard-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-heading text-lg font-bold">{`${r.name}, ${r.rating} of 5`}</span>{" "}
        <span className="text-sm font-bold">
          {r.insider ? "Insider: never shown" : r.status === "pending" ? "Waiting" : r.edit ? "Shown, with new words waiting" : shown ? "Shown on the site" : "Declined"}
        </span>
      </div>{" "}
      {r.scrubbed ? (
        <p className="mt-2 text-sm text-muted-foreground">Its words, name and email were deleted 90 days after it was declined.</p>
      ) : r.text ? (
        <p className="mt-2 whitespace-pre-line border-l-4 border-border pl-3 text-sm [overflow-wrap:anywhere]">{r.text}</p>
      ) : (
        <p className="mt-2 text-sm text-muted-foreground">A rating with no words.</p>
      )}{" "}
      {r.edit ? (
        <div className="mt-3 border-2 border-dashed border-border p-3">
          <p className="text-sm font-bold">{`New words from the reviewer, ${when(r.edit.at)}`}</p>{" "}
          <p className="mt-1 whitespace-pre-line text-sm [overflow-wrap:anywhere]">{r.edit.text || "None: they took their words out and left the stars."}</p>{" "}
          <p className="mt-2 text-sm">The words above stay on the site until you decide. Turn new words down only for one of these reasons, never for being less kind.</p>{" "}
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" data-act="approve-edit" disabled={busy} onClick={(e) => act(e.currentTarget, () => approveEdit({ id, at: r.edit!.at }))} className={`${BTN} bg-primary text-primary-foreground`}>
              Show the new words
            </button>{" "}
            {REASONS.map((x) =>
              x.id === "duplicate" || x.id === "other" ? null : (
                <button
                  key={x.id}
                  type="button"
                  data-act="decline-edit"
                  disabled={busy}
                  onClick={(e) => act(e.currentTarget, () => declineEdit({ id, at: r.edit!.at, reason: x.id as "spam" | "abusive" | "personal" | "unrelated" }))}
                  className={`${BTN} bg-background`}
                >
                  {`Turn down: ${x.label}`}
                </button>
              ),
            )}
          </div>
        </div>
      ) : null}{" "}
      {r.privateNote ? (
        <div className="mt-3 border-2 border-dashed border-border p-3">
          <p className="text-sm font-bold">Private note from the reviewer (never shown, and deleted after 90 days)</p>{" "}
          <p className="mt-1 whitespace-pre-line text-sm [overflow-wrap:anywhere]">{r.privateNote}</p>
        </div>
      ) : null}{" "}
      {r.quick || r.unchecked || r.viaLink ? (
        <p className="mt-2 text-sm font-bold">
          {[r.quick ? "Sent unusually fast (could be a script)" : null, r.unchecked ? "Sent without the check that it's a person" : null, r.viaLink ? "Email confirmed by a link we sent" : null]
            .filter(Boolean)
            .join(". ")}
        </p>
      ) : null}{" "}
      <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1 text-sm sm:grid-cols-[max-content_1fr] [&>*]:min-w-0">
        <dt className="font-bold">Left</dt> <dd>{`${when(r.createdAt)}${SOURCE_NOTE[r.source]}`}</dd>{" "}
        {r.via ? (
          <>
            <dt className="font-bold">Asked in</dt> <dd>{REVIEW_VIA_LABEL[r.via]}</dd>{" "}
          </>
        ) : null}
        {r.rater ? (
          <>
            <dt className="font-bold">Rated by</dt>{" "}
            <dd className="[overflow-wrap:anywhere]">{`${r.rater.email}, watching ${r.rater.caseNumber} (only you see this)`}</dd>{" "}
          </>
        ) : (
          <>
            <dt className="font-bold">Email</dt>{" "}
            <dd className="[overflow-wrap:anywhere]">
              {r.email ? `${r.email}${r.watchesCase ? " (watches a case on the site)" : ""}` : "None given"}
            </dd>{" "}
          </>
        )}
        {r.reviewedAt ? (
          <>
            <dt className="font-bold">Decided</dt>{" "}
            <dd className="[overflow-wrap:anywhere]">
              {`${when(r.reviewedAt)}${r.declineReason ? `: ${REASON_LABEL[r.declineReason] ?? r.declineReason}` : ""}${
                r.declineNote ? ` ("${r.declineNote}")` : ""
              }`}
            </dd>{" "}
          </>
        ) : null}
      </dl>{" "}
      {r.replaces ? (
        <p className="mt-2 text-sm">
          {`It replaces this person's ${r.replaces.rating}-star tap from an alert email (${when(r.replaces.createdAt)}). Approving it removes the tap, so they count once. Declining it puts the tap back in the queue.`}
        </p>
      ) : null}{" "}
      {r.maybeSameAs ? (
        <div className="mt-3 border-2 border-dashed border-border p-3">
          <p className="text-sm font-bold">Same person?</p>{" "}
          <p className="mt-1 text-sm">
            {`A ${r.maybeSameAs.rating}-star tap from an alert email came ${r.maybeSameAs.minutes} minutes ${
              r.maybeSameAs.createdAt <= r.createdAt ? "before" : "after"
            } this review, which came with no email address to tie them.`}
          </p>{" "}
          <button
            type="button"
            data-act="merge"
            disabled={busy}
            onClick={(e) => act(e.currentTarget, () => merge({ reviewId: id, ratingReviewId: r.maybeSameAs!.id as Id<"siteReviews"> }))}
            className={`${BTN} mt-2 border-2 border-input`}
          >
            Merge: they&apos;re one person
          </button>
        </div>
      ) : null}{" "}
      {r.insider ? null : (
        <div className="mt-3 flex flex-wrap gap-2">
          {r.status !== "approved" && !r.scrubbed ? (
            <button type="button" data-act="approve" disabled={busy} onClick={(e) => act(e.currentTarget, () => approve({ id, text: r.text }))} className={`${BTN} bg-primary text-primary-foreground`}>
              Approve and show
            </button>
          ) : null}{" "}
          {!choosing ? (
            <button
              ref={declineRef}
              type="button"
              data-act="decline"
              disabled={busy}
              onClick={() => {
                focusNext(() => firstReasonRef.current);
                setChoosing(true);
              }}
              className={`${BTN} bg-background`}
            >
              {r.status === "approved" ? "Take it down" : r.status === "declined" ? "Change the reason" : "Decline"}
            </button>
          ) : null}{" "}
          {!deleting ? (
            <button
              ref={deleteRef}
              type="button"
              data-act="delete"
              disabled={busy}
              onClick={() => {
                focusNext(() => keepRef.current);
                setDeleting(true);
              }}
              className={`${BTN} bg-background`}
            >
              Delete for good
            </button>
          ) : null}
        </div>
      )}{" "}
      {deleting ? (
        <div className="mt-3">
          <p className="text-sm font-bold">
            Delete this review and its note for good? Use it when the reviewer asks, or for a test. Declining keeps the
            rating and reason, but deleting keeps nothing.
          </p>{" "}
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" data-act="delete" disabled={busy} onClick={(e) => act(e.currentTarget, () => remove({ id }))} className={`${BTN} bg-background`}>
              Yes, delete it
            </button>{" "}
            <button
              ref={keepRef}
              type="button"
              disabled={busy}
              onClick={() => {
                focusNext(() => deleteRef.current);
                setDeleting(false);
              }}
              className={`${BTN} bg-background`}
            >
              Keep it
            </button>
          </div>
        </div>
      ) : null}{" "}
      {choosing ? (
        <fieldset className="mt-3">
          <legend className="text-sm font-bold">Why? Never for its stars.</legend>{" "}
          {writing ? (
            <form
              className="mt-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (!note.trim()) {
                  setError("Say why in a few words.");
                  return;
                }
                act((e.nativeEvent as SubmitEvent).submitter ?? e.currentTarget, async () => {
                  await decline({ id, reason: "other", note: note.trim() });
                  setChoosing(false);
                  setWriting(false);
                  setNote("");
                });
              }}
            >
              <label htmlFor={`why-${id}`} className="text-sm font-bold">
                In your words
              </label>{" "}
              <input
                id={`why-${id}`}
                type="text"
                value={note}
                maxLength={DECLINE_NOTE_MAX}
                autoFocus
                onChange={(e) => setNote(e.target.value)}
                className="mt-1 block min-h-[44px] w-full min-w-0 border-2 border-input bg-background px-3 text-sm"
              />{" "}
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="submit" data-act="decline" disabled={busy} className={`${BTN} bg-background`}>
                  Save
                </button>{" "}
                <button type="button" disabled={busy} onClick={() => setWriting(false)} className={`${BTN} bg-background`}>
                  Back
                </button>
              </div>
            </form>
          ) : (
            <div className="mt-2 flex flex-wrap gap-2">
              {REASONS.map((x, n) => (
                <button
                  key={x.id}
                  ref={n === 0 ? firstReasonRef : undefined}
                  type="button"
                  data-act="decline"
                  disabled={busy}
                  onClick={(e) =>
                    x.id === "other"
                      ? setWriting(true)
                      : act(e.currentTarget, async () => {
                          await decline({ id, reason: x.id });
                          setChoosing(false);
                        })
                  }
                  className={`${BTN} bg-background`}
                >
                  {x.label}
                </button>
              ))}{" "}
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  focusNext(() => declineRef.current);
                  setChoosing(false);
                }}
                className={`${BTN} bg-background`}
              >
                Cancel
              </button>
            </div>
          )}
        </fieldset>
      ) : null}{" "}
      {error ? (
        <p role="alert" className="mt-2 text-sm font-bold">
          {error}
        </p>
      ) : null}
    </li>
  );
}

export function ReviewsPanel({ data }: { data: ReviewsData | undefined }) {
  const [filter, setFilter] = useState<Filter>("all");
  if (!data) return <Skeleton className="h-64" />;
  const posted = data.decided.filter(isPosted);
  const declined = data.decided.filter((r) => !isPosted(r));
  const choices: { id: Filter; label: string }[] = [
    { id: "all", label: "All" },
    { id: "waiting", label: `Waiting (${data.waiting.length})` },
    { id: "posted", label: `Posted (${posted.length})` },
    { id: "declined", label: `Declined or kept off (${declined.length})` },
  ];
  const decidedShown = filter === "posted" ? posted : filter === "declined" ? declined : data.decided;
  const byVia = viaCounts([...data.waiting, ...data.decided]);
  return (
    <div className="space-y-8">
      {byVia ? <p className="text-base">{`Where they were asked: ${byVia}.`}</p> : null}
      <div role="group" aria-label="Show reviews" className="flex flex-wrap gap-2">
        {choices.map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={filter === c.id}
            onClick={() => setFilter(c.id)}
            className={choiceVariants({ on: filter === c.id })}
          >
            {c.label}
          </button>
        ))}
      </div>{" "}
      {filter === "posted" || filter === "declined" ? null : (
      <section aria-labelledby="reviews-waiting" data-rows="">
        <h2 id="reviews-waiting" data-rows-heading="" tabIndex={-1} className={CARD_TITLE}>
          {data.waiting.length ? `Waiting for you: ${data.waiting.length}` : "Nothing waiting"}
        </h2>{" "}
        <p className="mt-1 text-sm text-muted-foreground">
          Decline only spam, abuse or a review of something else, never a review for its stars. An approved review shows
          on /reviews and the homepage within about 10 minutes.
        </p>{" "}
        <PagedList
          className="mt-4"
          listClassName="space-y-4"
          items={data.waiting}
          noun="reviews"
          label="Reviews waiting"
          render={(r) => <ReviewCard key={r._id} r={r} />}
        />
      </section>
      )}{" "}
      {filter === "waiting" ? null : (
      <section aria-labelledby="reviews-decided" data-rows="">
        <h2 id="reviews-decided" data-rows-heading="" tabIndex={-1} className={CARD_TITLE}>
          {filter === "posted" ? "Posted on the site" : filter === "declined" ? "Declined or kept off" : "Decided"}
        </h2>{" "}
        {decidedShown.length ? (
          <PagedList
            key={filter}
            className="mt-4"
            listClassName="space-y-4"
            items={decidedShown}
            noun="reviews"
            label="Decided reviews"
            render={(r) => <ReviewCard key={r._id} r={r} />}
          />
        ) : (
          <p className="mt-1 text-sm text-muted-foreground">None here yet.</p>
        )}
      </section>
      )}
    </div>
  );
}
