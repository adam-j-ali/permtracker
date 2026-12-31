"use client";

/**
 * The receipt blocks this browser asked us to check (blockCheck.ts remembers each, with the day), with where
 * each stands now, beside the receipt alerts and block follows in Settings. A check request keeps nothing about who
 * asked (the Privacy Policy: only the block and when it was asked), so the list lives in this browser alone, and
 * removing a block takes it off this list; the ask itself stays counted.
 */

import { useEffect, useState } from "react";
import { IntentLink } from "@/components/ui/intent-link";

import { Button } from "@/components/ui/button";
import { ASKED_PREFIX, standingWords, type Standing } from "@/components/uscis/blockCheck";
import { convexSiteUrl } from "@/lib/convexSite";
import { isBlock } from "@convex/lib/receiptBlocks";

/** Blocks the list reads at most. */
const MAX_LISTED = 20;

interface Asked {
  block: string;
  /** The day it was asked, as the browser wrote it ("Sun Nov 29 2026"). */
  on: string;
}

/** The blocks this browser asked for, newest key order; nothing when storage is blocked. */
export function readAskedBlocks(): Asked[] {
  try {
    const out: Asked[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (!key?.startsWith(ASKED_PREFIX)) continue;
      const block = key.slice(ASKED_PREFIX.length);
      if (!isBlock(block)) continue;
      out.push({ block, on: window.localStorage.getItem(key) ?? "" });
    }
    return out.sort((a, b) => a.block.localeCompare(b.block)).slice(0, MAX_LISTED);
  } catch {
    return [];
  }
}

const askedDay = (on: string) => {
  const d = new Date(on);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
};

export function AskedBlocksList() {
  const [asked, setAsked] = useState<Asked[]>([]);
  const [standing, setStanding] = useState<Record<string, Standing>>({});

  useEffect(() => {
    const list = readAskedBlocks();
    setAsked(list);
    let live = true;
    for (const { block } of list) {
      const url = convexSiteUrl(`/block-queue?block=${encodeURIComponent(block)}`);
      if (!url) continue;
      fetch(url, { cache: "no-store" })
        .then(async (r) => (r.ok ? ((await r.json()) as Standing) : null))
        .then((s) => {
          if (live && s?.ok) setStanding((prev) => ({ ...prev, [block]: s }));
        })
        .catch(() => {
          /* the row says where the block stands once it can be read */
        });
    }
    return () => {
      live = false;
    };
  }, []);

  if (asked.length === 0) return null;

  const remove = (block: string) => {
    try {
      window.localStorage.removeItem(`${ASKED_PREFIX}${block}`);
    } catch {
      /* storage blocked: the row still leaves the list for now */
    }
    setAsked((prev) => prev.filter((a) => a.block !== block));
  };

  return (
    <div className="mt-6">
      <h4 className="text-sm font-bold">Receipt blocks you asked us to check</h4>{" "}
      <p className="mt-1 text-sm text-muted-foreground">
        Kept in this browser only, since we keep nothing about who asks. Removing one takes it off this list.
      </p>
      <ul className="mt-2 divide-y divide-border border-y-2 border-border">
        {asked.map(({ block, on }) => {
          const s = standing[block];
          const day = askedDay(on);
          return (
            <li key={block} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold">
                  <IntentLink href={`/uscis-receipt-blocks/${block}`} className="link font-mono">
                    {block}
                  </IntentLink>
                  {day ? ` asked ${day}` : ""}
                </p>{" "}
                <p className="text-sm text-muted-foreground">{s ? standingWords(s) || "Waiting to join the line." : "Reading where it stands…"}</p>
              </div>{" "}
              <Button
                variant="outline"
                size="sm"
                className="min-h-[44px]"
                aria-label={`Remove ${block} from this list`}
                onClick={() => remove(block)}
              >
                Remove
              </Button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
