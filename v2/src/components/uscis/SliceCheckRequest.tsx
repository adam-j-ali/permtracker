"use client";

/**
 * "Check the rest" on a receipt range wider than a block (convex/lib/receiptSlices.ts): a 7-character range holds ten
 * online blocks, some checked number by number and the rest only sampled. One press asks for each of its blocks that
 * holds cases and isn't checked in full, one vote each through the block page's own request (convex/blockRequests.ts),
 * so that request's limits hold: one vote per connection per block a day, a few blocks per connection a day, and the
 * site's hourly cap. Each block's answer is said beside its name; a refusal for the connection or the site stops the
 * rest, which would be refused the same way.
 */

import { IntentLink } from "@/components/ui/intent-link";
import { useEffect, useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { ASKED_PREFIX } from "@/components/uscis/blockCheck";
import { convexSiteUrl } from "@/lib/convexSite";
import { CARD_TITLE } from "@/lib/pageTitle";

/** `others`: some of the range's blocks are already checked in full, so these are the others. */
export function SliceCheckRequest({ blocks, others = false }: { blocks: readonly string[]; others?: boolean }) {
  const noteId = useId();
  const [asked, setAsked] = useState<ReadonlySet<string>>(new Set());
  const [sending, setSending] = useState(false);
  const [answers, setAnswers] = useState<[block: string, words: string][]>([]);
  const askUrl = convexSiteUrl("/block-request");

  useEffect(() => {
    try {
      const today = new Date().toDateString();
      setAsked(new Set(blocks.filter((b) => window.localStorage.getItem(`${ASKED_PREFIX}${b}`) === today)));
    } catch {
      /* storage blocked: the server still counts one vote per connection a day */
    }
  }, [blocks]);

  if (!askUrl || !blocks.length) return null;
  const left = blocks.filter((b) => !asked.has(b));

  async function ask() {
    if (sending || !askUrl) return;
    setSending(true);
    const said: [string, string][] = [];
    const done = new Set(asked);
    for (const block of left) {
      try {
        const res = await fetch(askUrl, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ block }) });
        const body = (await res.json().catch(() => null)) as { ok?: boolean; message?: string } | null;
        said.push([block, String(body?.message ?? "Something went wrong. Try again in a moment.")]);
        if (res.ok && body?.ok) {
          done.add(block);
          try {
            window.localStorage.setItem(`${ASKED_PREFIX}${block}`, new Date().toDateString());
          } catch {
            /* storage blocked */
          }
        }
        if (res.status === 429) break;
      } catch {
        said.push([block, "Couldn't reach the server. Try again in a moment."]);
        break;
      }
    }
    setAsked(done);
    setAnswers(said);
    setSending(false);
  }

  const n = blocks.length;
  return (
    <div className="mt-6 max-w-2xl border-2 border-border bg-card p-5 print:hidden">
      <h2 className={CARD_TITLE}>{n === 1 ? (others ? "Check the other block in full" : "Check its block in full") : `Check ${others ? "the other" : "its"} ${n} blocks in full`}</h2>{" "}
      <p className="mt-2 text-base leading-relaxed">
        We check whole blocks people ask for, the most asked first. A block takes about an hour once its turn comes, and
        each block&apos;s page says where it stands.
      </p>{" "}
      <ul className="mt-3 flex flex-wrap gap-2">
        {blocks.map((b) => (
          <li key={b}>
            {" "}
            <IntentLink href={`/uscis-receipt-blocks/${b}`} className="inline-flex min-h-11 items-center border-2 border-border bg-tint px-3 font-mono font-bold hover:bg-card">
              {b}
            </IntentLink>
          </li>
        ))}
      </ul>{" "}
      <ul id={noteId} className="mt-3 space-y-1 text-base" aria-live="polite">
        {answers.map(([b, words]) => (
          <li key={b}>
            <span className="font-mono font-bold">{b}</span>: {words}
          </li>
        ))}
      </ul>{" "}
      <Button
        type="button"
        size="lg"
        className="mt-3"
        onClick={ask}
        disabled={!left.length}
        loading={sending}
        aria-describedby={noteId}
        data-ph-capture-attribute-cta="slice-check-request"
      >
        {!left.length ? "Asked" : left.length === n ? (n === 1 ? "Ask us to check it" : `Ask us to check all ${n}`) : `Ask us to check the other ${left.length}`}
      </Button>
    </div>
  );
}
