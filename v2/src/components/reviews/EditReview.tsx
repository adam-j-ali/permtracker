"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CircleNotchIcon } from "@phosphor-icons/react";

import { Button } from "@/components/ui/button";
import { CharLimit } from "@/components/ui/char-limit";
import { analytics } from "@/lib/analytics";
import { convexSiteUrl } from "@/lib/convexSite";
import { forgetSentReview, sentReview, type SentReview } from "@/lib/reviews/sentReview";
import { REVIEW_TEXT_MAX } from "@convex/lib/siteReview";

/**
 * Change the words of a review already sent from this browser (POST /review/edit). The words are read from the
 * server when the box opens, so nothing of the review is kept in the browser but its key. The stars and the name
 * stay as they were; a review already shown keeps its approved words until the new ones are read.
 */

type Mine = { rating: number; text: string; shown: boolean; waiting: boolean };
type Reply = { ok?: boolean; message?: string; review?: Mine } | null;

async function ask(sent: SentReview, text?: string): Promise<{ status: number; body: Reply }> {
  const url = convexSiteUrl("/review/edit");
  if (!url) throw new Error("no Convex deployment");
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ reviewId: sent.reviewId, editToken: sent.editToken, ...(text === undefined ? {} : { text }) }),
  });
  return { status: res.status, body: (await res.json().catch(() => null)) as Reply };
}

const UNREACHED = "Couldn't reach the server. Please try again in a minute.";

export function EditReview({ sent }: { sent: SentReview }) {
  const [mine, setMine] = useState<Mine | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const done = useRef<HTMLParagraphElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const boxId = useId();

  useEffect(() => {
    if (mine) box.current?.focus();
  }, [mine]);
  useEffect(() => {
    if (saved) done.current?.focus();
  }, [saved]);

  const open = async () => {
    setBusy(true);
    setProblem(null);
    setSaved(null);
    try {
      const { status, body } = await ask(sent);
      if (body?.ok && body.review) setMine(body.review);
      else {
        setProblem(body?.message ?? `The review couldn't be opened (HTTP ${status}). Please try again.`);
        // Deleted, or decided: the key opens nothing any more.
        if (status === 404) forgetSentReview();
      }
    } catch (err) {
      console.warn("[reviews] opening the sent review failed:", String(err));
      setProblem(UNREACHED);
    } finally {
      setBusy(false);
    }
  };

  const save = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    const text = box.current?.value ?? "";
    setBusy(true);
    setProblem(null);
    try {
      const { status, body } = await ask(sent, text);
      if (body?.ok) {
        setMine(null);
        setSaved(body.message ?? "Your new words are saved.");
        analytics.capture("review_edited", { hasText: text.trim().length > 0 });
        return;
      }
      setProblem(body?.message ?? `The change couldn't be saved (HTTP ${status}). Please try again.`);
      analytics.capture("review_edit_failed", { status });
      box.current?.focus();
    } catch (err) {
      console.warn("[reviews] changing the sent review failed:", String(err));
      setProblem(UNREACHED);
      box.current?.focus();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="text-left">
      {saved ? (
        <p ref={done} tabIndex={-1} className="text-base font-semibold outline-none">
          {saved}
        </p>
      ) : null}{" "}
      {mine ? (
        <form method="post" noValidate onSubmit={save}>
          <label htmlFor={boxId} className="text-base font-bold">
            Your review
          </label>{" "}
          {mine.shown ? (
            <p className="mt-1 text-base text-muted-foreground">
              {mine.waiting
                ? "These are the newest words you sent. We haven't read them yet, so the site still shows the ones before."
                : "The site keeps showing these words until we've read the new ones."}
            </p>
          ) : null}{" "}
          <CharLimit max={REVIEW_TEXT_MAX} aria-describedby={problem ? `${boxId}-problem` : undefined} aria-invalid={problem ? true : undefined}>
            <textarea
              id={boxId}
              ref={box}
              name="text"
              rows={5}
              autoComplete="off"
              defaultValue={mine.text}
              className="mt-2 w-full min-w-0 resize-y border-2 border-input bg-background px-4 py-3 text-lg outline-hidden focus:ring-2 focus:ring-primary aria-[invalid=true]:border-destructive"
            />
          </CharLimit>{" "}
          <div className="mt-3 flex flex-wrap gap-3">
            <Button type="submit" disabled={busy}>
              {busy ? <CircleNotchIcon className="size-5 motion-safe:animate-spin" aria-hidden="true" /> : null}
              {busy ? "Saving" : "Save the new words"}
            </Button>{" "}
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => {
                setMine(null);
                setProblem(null);
                requestAnimationFrame(() => opener.current?.focus());
              }}
            >
              Keep it as it is
            </Button>
          </div>
        </form>
      ) : (
        <Button ref={opener} type="button" variant="outline" disabled={busy} onClick={() => void open()} className={saved ? "mt-3" : undefined}>
          {saved ? "Change the words again" : "Change the words of your review"}
        </Button>
      )}{" "}
      <p id={`${boxId}-problem`} role="status" className="mt-2 text-base font-bold empty:hidden">
        {problem ?? ""}
      </p>
    </div>
  );
}

/** Above the form, for a browser that has already sent a review: change its words rather than write a second one. */
export function SentBefore() {
  const [sent, setSent] = useState<SentReview | null>(null);
  // Read after the first paint: the server can't know, and its HTML has to match.
  useEffect(() => setSent(sentReview()), []);
  if (!sent) return null;
  return (
    <section aria-label="Your last review" className="mx-auto mb-10 max-w-lg border-2 border-border bg-card p-5">
      <p className="text-lg font-bold">You&apos;ve sent us a review from this browser.</p>{" "}
      <div className="mt-3">
        <EditReview sent={sent} />
      </div>
    </section>
  );
}
