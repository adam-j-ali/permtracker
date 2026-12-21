"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { ImageSquareIcon, ShareNetworkIcon } from "@phosphor-icons/react";

import { buttonVariants } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { keepWhole } from "@/components/ui/keep-whole";
import { analytics } from "@/lib/analytics";

/**
 * The day in one line, to paste into a chat.
 *
 * People pass these counts around in group chats every evening. The line is plain text with the page's address
 * typed out (no link preview needed, and a chat that strips links still shows where it came from), it's on the
 * page as text so it can be selected by hand, and on a phone the Share button hands it to the chat app.
 *
 * Where the line's facts also make a picture (`picture`), "Make a picture" opens it under the line. The picture is a
 * part loaded only when asked for (next/dynamic), so the page carries none of its drawing code until then.
 */
export function ShareLine({
  line,
  day,
  event = "daily_line_shared",
  quiet = false,
  picture,
  className,
}: {
  line: string;
  day: string;
  /** The analytics event a share records (the day's page by default; a receipt block's card names its own). */
  event?: string;
  /** Outline buttons, for a page whose one lime action is something else (following, saving). */
  quiet?: boolean;
  /** The same facts as a square picture to share: a lazily loaded part, mounted only once it's asked for. */
  picture?: ReactNode;
  className?: string;
}) {
  // The share sheet exists on phones and a few desktops. Asked after mount: the server can't know.
  const [canShare, setCanShare] = useState(false);
  useEffect(() => {
    setCanShare(typeof navigator !== "undefined" && typeof navigator.share === "function");
  }, []);
  const [showPicture, setShowPicture] = useState(false);
  const pictureId = useId();

  async function share() {
    try {
      await navigator.share({ text: line });
      analytics.capture(event, { day, via: "share-sheet" });
    } catch {
      // Closed without sharing, or refused: the line and the copy button are still there.
    }
  }

  return (
    <div className={className}>
      {/* A form's number in the line (I-485, I-765) never splits at its hyphen; the copied text stays the plain line. */}
      <p className="max-w-3xl border-l-4 border-foreground bg-tint px-4 py-3 text-base leading-relaxed text-foreground">{keepWhole(line)}</p>{" "}
      <div className="mt-3 flex flex-wrap gap-2">
        {canShare ? (
          <button type="button" onClick={share} className={buttonVariants({ variant: quiet ? "outline" : "default", size: "default" })}>
            <ShareNetworkIcon size={16} weight="bold" aria-hidden="true" /> Share this
          </button>
        ) : null}{" "}
        <CopyButton
          text={line}
          label="Copy this line"
          variant={canShare || quiet ? "outline" : "default"}
          onCopied={() => analytics.capture(event, { day, via: "copy" })}
        />{" "}
        {picture ? (
          // Never the lime: the line's own share stays the action here.
          <button
            type="button"
            aria-expanded={showPicture}
            aria-controls={pictureId}
            onClick={() => setShowPicture((v) => !v)}
            className={buttonVariants({ variant: "outline", size: "default" })}
          >
            <ImageSquareIcon size={16} weight="bold" aria-hidden="true" /> {showPicture ? "Hide the picture" : "Make a picture"}
          </button>
        ) : null}
      </div>{" "}
      {picture ? (
        <div id={pictureId} className={showPicture ? "mt-5" : undefined}>
          {showPicture ? picture : null}
        </div>
      ) : null}
    </div>
  );
}
