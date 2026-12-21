"use client";

import { useMemo } from "react";

import { analytics } from "@/lib/analytics";
import { pictureAlt, type TimelineCard } from "@/lib/timelinePicture";
import { layoutPicture } from "@/lib/timelinePictureLayout";

import { SharePicture } from "./SharePicture";

/**
 * One picture per form, each with one tap to share it or save it as a PNG (SharePicture, the share pictures' one
 * preview and pair of buttons).
 *
 * Nothing leaves the browser to make it. `event` names the analytics event a share or save records, with nothing
 * about the case; leave it out where the page promises nothing is sent (the account reader).
 */
export function TimelinePictures({ cards, event, className }: { cards: readonly TimelineCard[]; event?: string; className?: string }) {
  return (
    <ul className={`grid grid-cols-1 gap-10 sm:grid-cols-2 [&>*]:min-w-0 ${className ?? ""}`}>
      {cards.map((card, i) => (
        <li key={`${card.form}-${i}`}>
          <OnePicture card={card} event={event} />
        </li>
      ))}
    </ul>
  );
}

/** "I-485" to "permtracker-i-485-timeline.png": the form only, never a number. */
const fileName = (card: TimelineCard) => `permtracker-${card.form.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-timeline.png`;

function OnePicture({ card, event }: { card: TimelineCard; event?: string }) {
  const layout = useMemo(() => layoutPicture(card), [card]);
  const alt = useMemo(() => pictureAlt(card), [card]);
  return (
    <SharePicture
      layout={layout}
      alt={alt}
      fileName={fileName(card)}
      title={`My ${card.form} timeline`}
      what={card.form === "Your case" ? "your case" : `the ${card.form}`}
      onShared={event ? (how) => analytics.capture(event, { via: how }) : undefined}
    />
  );
}
