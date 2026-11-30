"use client";

import { useEffect, useMemo, useState } from "react";
import { DownloadSimpleIcon, ShareNetworkIcon } from "@phosphor-icons/react";

import { Button } from "@/components/ui/button";
import { analytics } from "@/lib/analytics";
import { pictureAlt, type TimelineCard } from "@/lib/timelinePicture";
import { pictureFile } from "@/lib/timelinePictureCanvas";
import { layoutPicture } from "@/lib/timelinePictureLayout";

import { TimelinePictureSvg } from "./TimelinePictureSvg";

/**
 * One picture per form, each with one tap to share it (the phone's share sheet, where the browser can hand it a file)
 * or save it as a PNG. The preview is the same layout drawn as an SVG; the file is drawn on a canvas in this tab as
 * soon as the picture shows, so the share sheet opens on the tap itself (Safari refuses a share that waits on work).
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
  // Each button names its form, so two pictures on one page never share a button name (WCAG 2.4.6).
  const what = card.form === "Your case" ? "your case" : `the ${card.form}`;
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [state, setState] = useState<"making" | "ready" | "failed">("making");
  const [shareable, setShareable] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let made: string | null = null;
    setState("making");
    void pictureFile(layout, fileName(card))
      .then((f) => {
        if (cancelled) return;
        if (!f) {
          setState("failed");
          return;
        }
        made = URL.createObjectURL(f);
        setFile(f);
        setUrl(made);
        setShareable(typeof navigator.canShare === "function" && navigator.canShare({ files: [f] }));
        setState("ready");
      })
      .catch(() => {
        if (!cancelled) setState("failed");
      });
    return () => {
      cancelled = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [layout, card]);

  const record = (via: "share-sheet" | "download") => {
    if (event) analytics.capture(event, { via });
  };

  async function share() {
    if (!file) return;
    try {
      await navigator.share({ files: [file], title: `My ${card.form} timeline` });
      record("share-sheet");
    } catch {
      // Closed without sharing: the picture and Save are still there.
    }
  }

  function save() {
    if (!url) return;
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName(card);
    document.body.appendChild(a);
    a.click();
    a.remove();
    record("download");
  }

  return (
    <div>
      <TimelinePictureSvg layout={layout} label={alt} className="block h-auto w-full max-w-md border-2 border-border" />{" "}
      {state === "failed" ? (
        <p className="mt-3 text-base">This browser can&apos;t make the picture file. A screenshot of the picture works too.</p>
      ) : (
        <div className="mt-4 flex flex-wrap gap-3">
          {shareable ? (
            <Button type="button" onClick={share} aria-label={`Share picture of ${what}`}>
              <ShareNetworkIcon size={18} weight="bold" aria-hidden="true" /> Share picture
            </Button>
          ) : null}{" "}
          <Button type="button" variant={shareable ? "outline" : "default"} onClick={save} loading={state === "making"} aria-label={`Save picture of ${what}`}>
            <DownloadSimpleIcon size={18} weight="bold" aria-hidden="true" /> Save picture
          </Button>
        </div>
      )}
    </div>
  );
}
