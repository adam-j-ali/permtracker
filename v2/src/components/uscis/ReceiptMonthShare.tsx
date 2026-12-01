"use client";

/**
 * "Share" on one receipt month of a USCIS form's page (the I-765 page's April 2026, say): a button in the month's row
 * that opens a fold under it with the month's dated picture and the ways it travels. On a phone the share sheet hands
 * the text to a chat app; anywhere, the text (each part's share and count, the day, the link), the link alone, the
 * picture to paste, or the picture to save. The link opens the page marked at the month, and its preview is the
 * month's own card (the bar's shape, no figure). One status line says what happened, including when a browser
 * can't copy. Modelled on the PERM month's share (components/queue/MonthShareBlock.tsx).
 */

import { useEffect, useState } from "react";
import { CheckIcon, CopyIcon, DownloadSimpleIcon, LinkIcon, ShareNetworkIcon, TextAlignLeftIcon } from "@phosphor-icons/react";

import { buttonVariants } from "@/components/ui/button";
import { keepWhole } from "@/components/ui/keep-whole";
import { analytics } from "@/lib/analytics";
import { copyPicture } from "@/lib/share/copyPicture";
import { cn } from "@/lib/utils";
import type { FormMonthShare } from "@/lib/uscisMonthShare";

/** What a share of one month sends to analytics, by the way it went. */
export const RECEIPT_MONTH_SHARE_EVENT = "uscis_month_share";

type Action = "sheet" | "text" | "link" | "image" | "save";

export type ReceiptMonthShareProps = Pick<FormMonthShare, "form" | "slug" | "month" | "label" | "text" | "url" | "path" | "alt">;

export function ReceiptMonthShare({ share, className }: { share: ReceiptMonthShareProps; className?: string }) {
  const { form, slug, month, label, text, url, path, alt } = share;
  const src = `${path}/share.png`;
  const panelId = `share-${slug}-${month}`;
  const [open, setOpen] = useState(false);
  const [said, setSaid] = useState<{ action: Action; ok: boolean; text: string } | null>(null);
  // The share sheet exists on phones and a few desktops. Asked after mount: the server can't know.
  const [canShare, setCanShare] = useState(false);
  useEffect(() => {
    setCanShare(typeof navigator !== "undefined" && typeof navigator.share === "function");
  }, []);

  const done = (action: Action, ok: boolean, words: string) => {
    setSaid({ action, ok, text: words });
    if (ok) analytics.capture(RECEIPT_MONTH_SHARE_EVENT, { action, form, month });
  };

  const sheet = async () => {
    try {
      await navigator.share({ text });
      done("sheet", true, `${label} shared.`);
    } catch {
      // Closed without sharing, or refused: the text and the copy buttons are still there.
    }
  };

  const copy = async (action: "text" | "link") => {
    try {
      await navigator.clipboard.writeText(action === "text" ? text : url);
      done(action, true, action === "text" ? "Text copied, with the link. Paste it into a chat." : `Link to ${label} copied.`);
    } catch {
      done(action, false, "This browser didn't allow copying. Select the text below instead.");
    }
  };

  const image = async () => {
    try {
      await copyPicture(src);
      done("image", true, "Picture copied. Paste it into a chat or a post.");
    } catch {
      done("image", false, "This browser can't copy pictures. Save it instead.");
    }
  };

  const button = buttonVariants({ variant: "outline", size: "default", className: "w-full justify-start" });
  const icon = (action: Action, Idle: typeof CopyIcon) =>
    said?.action === action && said.ok ? <CheckIcon size={18} weight="bold" aria-hidden="true" /> : <Idle size={18} weight="bold" aria-hidden="true" />;

  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((o) => !o)}
        // Quiet in a list of twelve months: no box, the hover wash, and the wash kept while its fold is open.
        className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "aria-expanded:bg-accent", className)}
      >
        <ShareNetworkIcon size={18} weight="bold" aria-hidden="true" />
        Share{" "}
        <span className="sr-only">{label}</span>
      </button>{" "}
      {open ? (
        <section id={panelId} aria-label={`Share ${label}`} className="col-span-full mt-2 bg-tint p-4 sm:p-5">
          <div className="grid grid-cols-1 gap-5 md:grid-cols-[minmax(0,1fr)_14rem] [&>*]:min-w-0">
            {/* A plain img: the picture is drawn by our own route and already sized. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} width={1200} height={630} alt={alt} className="block h-auto w-full max-w-[560px] border-2 border-foreground bg-card" />{" "}
            <div className="grid grid-cols-1 content-start gap-3 sm:grid-cols-2 md:grid-cols-1 [&>*]:min-w-0">
              {canShare ? (
                <button type="button" onClick={sheet} className={buttonVariants({ variant: "default", size: "default", className: "w-full justify-start" })}>
                  {icon("sheet", ShareNetworkIcon)}
                  Share to a chat
                </button>
              ) : null}{" "}
              <button type="button" onClick={() => copy("text")} className={button}>
                {icon("text", TextAlignLeftIcon)}
                Copy text
              </button>{" "}
              <button type="button" onClick={() => copy("link")} className={button}>
                {icon("link", LinkIcon)}
                Copy link
              </button>{" "}
              <button type="button" onClick={image} className={button}>
                {icon("image", CopyIcon)}
                Copy picture
              </button>{" "}
              <a href={src} download={`${slug}-${month}.png`} onClick={() => done("save", true, `Saving the ${label} picture.`)} className={button}>
                {icon("save", DownloadSimpleIcon)}
                Save picture
              </a>
            </div>
          </div>{" "}
          {/* Right under the buttons, so a phone shows what happened beside the button pressed. */}
          <p role="status" aria-live="polite" className="mt-3 min-h-6 text-sm text-soft">
            {said?.text ?? ""}
          </p>{" "}
          <p className="mt-3 text-sm font-bold">The text</p>{" "}
          {/* The text as it's copied, a line each; a form's number (I-485) never splits at its hyphen, the link may. */}
          <p className="mt-2 max-w-3xl border-l-4 border-foreground bg-card px-4 py-3 text-base leading-relaxed">
            {text.split("\n").map((line, i) => (
              <span key={i} className={cn("block", /^https?:\/\//.test(line) && "[overflow-wrap:anywhere]")}>
                {keepWhole(line)}{" "}
              </span>
            ))}
          </p>
        </section>
      ) : null}
    </>
  );
}
