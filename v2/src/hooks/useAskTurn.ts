"use client";

import { useEffect, useState } from "react";

/**
 * One question at a time on a page. A question that wants to be asked joins the line with a hidden marker where it
 * would stand; only the one whose turn it is shows. The turn goes to the lowest rank, then the first on the page, and
 * stays until that question is answered, closed or folded away. One inside a folded section can't hold the turn: it
 * would hide the others while nobody sees it.
 */
interface Waiting {
  marker: HTMLElement;
  rank: number;
  tell: (mine: boolean) => void;
}

const line = new Set<Waiting>();
let holder: Waiting | null = null;

const visible = (w: Waiting) => w.marker.parentElement?.checkVisibility?.() ?? true;

function settle(): void {
  const able = [...line].filter(visible);
  const best = Math.min(...able.map((w) => w.rank));
  if (!holder || !able.includes(holder) || holder.rank > best) {
    holder =
      able
        .filter((w) => w.rank === best)
        .sort((a, b) => (a.marker.compareDocumentPosition(b.marker) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))[0] ?? null;
  }
  for (const w of line) w.tell(w === holder);
}

/** Whether a question has the turn now, for the review ask, which waits for them all. */
export function someoneIsAsking(): boolean {
  return holder !== null;
}

/**
 * `wants`: the question is open and would show. Render `<span ref={marker} hidden />` whenever it wants to, always the
 * same span in the same place, and the question beside it only when `mine`. A question the server's first drawing
 * holds also shows while `untold`, so it doesn't arrive after the page and push it.
 */
export function useAskTurn(wants: boolean, rank = 1): { marker: (el: HTMLElement | null) => void; mine: boolean; untold: boolean } {
  const [el, setEl] = useState<HTMLElement | null>(null);
  // null until the line has said either way.
  const [mine, setMine] = useState<boolean | null>(null);
  useEffect(() => {
    if (!wants || !el) {
      setMine(null);
      return;
    }
    const me: Waiting = { marker: el, rank, tell: setMine };
    line.add(me);
    settle();
    // A fold opening or closing changes who can be seen; `toggle` doesn't bubble, so it's caught on the way down. One
    // listener serves the whole line: adding the same function again does nothing.
    document.addEventListener("toggle", settle, true);
    return () => {
      line.delete(me);
      if (line.size === 0) document.removeEventListener("toggle", settle, true);
      if (holder === me) holder = null;
      settle();
    };
  }, [wants, el, rank]);
  return { marker: setEl, mine: wants && mine === true, untold: wants && mine === null };
}
