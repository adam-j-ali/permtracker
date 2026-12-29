"use client";

import { useEffect, useState } from "react";
import { DownloadSimpleIcon, ShareNetworkIcon } from "@phosphor-icons/react";

import { Button } from "@/components/ui/button";
import type { PictureLayout } from "@/lib/pictureFrame";
import { pictureFile } from "@/lib/timelinePictureCanvas";

import { TimelinePictureSvg } from "./TimelinePictureSvg";

/**
 * One share picture with one tap to share it (the phone's share sheet, where the browser can hand it a file) or save it
 * as a PNG. The preview is the layout drawn as an SVG, named by `alt`; the file is drawn on a canvas in this tab as soon
 * as the picture shows, so the share sheet opens on the tap itself (Safari refuses a share that waits on work).
 *
 * Nothing leaves the browser to make it. `onShared` hears each share or save, for the caller's analytics; leave it out
 * where the page promises nothing is sent (the account reader). `what` names the picture in each button's name, so two
 * pictures on one page never share a button name (WCAG 2.4.6).
 */
export function SharePicture({
  layout,
  alt,
  fileName,
  title,
  what,
  onShared,
  quiet = false,
  className,
}: {
  layout: PictureLayout;
  alt: string;
  fileName: string;
  /** The share sheet's title for the file. */
  title: string;
  what: string;
  onShared?: (how: "share-sheet" | "download") => void;
  /** Outline buttons, where the picture opens beside a page's own lime action (the line it repeats, a follow). */
  quiet?: boolean;
  className?: string;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [state, setState] = useState<"making" | "ready" | "failed">("making");
  const [shareable, setShareable] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let made: string | null = null;
    setState("making");
    void pictureFile(layout, fileName)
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
  }, [layout, fileName]);

  async function share() {
    if (!file) return;
    try {
      await navigator.share({ files: [file], title });
      onShared?.("share-sheet");
    } catch {
      // Closed without sharing: the picture and Save are still there.
    }
  }

  function save() {
    if (!url) return;
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    onShared?.("download");
  }

  return (
    <div data-next-step className={className}>
      <TimelinePictureSvg layout={layout} label={alt} className="block h-auto w-full max-w-md border-2 border-border" />{" "}
      {state === "failed" ? (
        <p className="mt-3 text-base">This browser can&apos;t make the picture file. A screenshot of the picture works too.</p>
      ) : (
        <div className="mt-4 flex flex-wrap gap-3">
          {shareable ? (
            <Button type="button" variant={quiet ? "outline" : "default"} onClick={share} aria-label={`Share picture of ${what}`}>
              <ShareNetworkIcon size={18} weight="bold" aria-hidden="true" /> Share picture
            </Button>
          ) : null}{" "}
          <Button type="button" variant={shareable || quiet ? "outline" : "default"} onClick={save} loading={state === "making"} aria-label={`Save picture of ${what}`}>
            <DownloadSimpleIcon size={18} weight="bold" aria-hidden="true" /> Save picture
          </Button>
        </div>
      )}
    </div>
  );
}
