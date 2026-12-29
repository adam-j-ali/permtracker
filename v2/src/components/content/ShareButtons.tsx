"use client";

/**
 * ShareButtons
 *
 * Share a page: WhatsApp, Telegram, X, LinkedIn, or copy the link. A copied link shows a
 * tick for two seconds. With `sentence`, the title is the page's own answer: it goes with the
 * link when copied too.
 */

import * as React from "react";
import { CheckIcon, LinkedinLogoIcon, LinkIcon, WhatsappLogoIcon, XLogoIcon } from "@phosphor-icons/react";
import { BrandMark } from "@/components/ui/brand-mark";
import { SITE_URL } from "@/lib/constants/site";
interface ShareButtonsProps {
  title: string;
  url: string;
  sentence?: boolean;
}

export default function ShareButtons({ title, url, sentence = false }: ShareButtonsProps) {
  const [copied, setCopied] = React.useState(false);

  // The canonical origin on both server and client. Reading
  // `window.location.origin` here made the server render one href and the
  // client another, which React reports as a hydration mismatch it will not
  // patch, so the client's value was silently discarded anyway. A share link
  // should carry the canonical host regardless of where the page was opened.
  const fullUrl = `${SITE_URL}${url}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(sentence ? `${title} ${fullUrl}` : fullUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API unavailable (HTTP context, denied permission) — expected
    }
  };

  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(`${title} ${fullUrl}`)}`;
  const telegramUrl = `https://t.me/share/url?url=${encodeURIComponent(fullUrl)}&text=${encodeURIComponent(title)}`;
  const twitterUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(title)}&url=${encodeURIComponent(fullUrl)}`;
  const linkedinUrl = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(fullUrl)}`;

  const buttonClass =
    "flex size-11 items-center justify-center border-input bg-card transition-[color,background-color,border-color,box-shadow,transform] hover:bg-accent active:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring border";

  return (
    <div data-next-step className="flex flex-wrap items-center gap-3">
      <span className="font-heading text-sm font-bold text-muted-foreground">
        Share
      </span>{" "}

      <a
        href={whatsappUrl}
        target="_blank"
        rel="noopener noreferrer"
        className={buttonClass}
        aria-label="Share on WhatsApp"
      >
        <WhatsappLogoIcon className="size-4" aria-hidden="true" />
      </a>{" "}

      <a
        href={telegramUrl}
        target="_blank"
        rel="noopener noreferrer"
        className={buttonClass}
        aria-label="Share on Telegram"
      >
        <BrandMark brand="telegram" className="size-5" />
      </a>{" "}

      <a
        href={twitterUrl}
        target="_blank"
        rel="noopener noreferrer"
        className={buttonClass}
        aria-label="Share on X (Twitter)"
      >
        <XLogoIcon className="size-4" aria-hidden="true" />
      </a>{" "}

      <a
        href={linkedinUrl}
        target="_blank"
        rel="noopener noreferrer"
        className={buttonClass}
        aria-label="Share on LinkedIn"
      >
        <LinkedinLogoIcon className="size-4" aria-hidden="true" />
      </a>{" "}

      <button
        type="button"
        onClick={handleCopy}
        className={buttonClass}
        aria-label={copied ? "Copied" : sentence ? "Copy the answer and its link" : "Copy link"}
      >
        {copied ? (
          <CheckIcon className="size-4 text-primary-text" aria-hidden="true" />
        ) : (
          <LinkIcon className="size-4" aria-hidden="true" />
        )}
      </button>
    </div>
  );
}
