"use client";

/**
 * Google Analytics 4 (src/lib/ga4.ts holds the rules): loads once a visitor may be counted, sends one page view per
 * address with private parameters and identifiers taken out, and in the places whose law asks first, asks: two
 * buttons along the foot of the screen, the answer kept in this browser. Nothing at all without the measurement ID,
 * for a browser switched off or sending the privacy signal, or on a page whose address is itself a key (/share/*).
 *
 * With the visit-link switch on (src/lib/visitConsent.ts) the one question covers PostHog's cookie too, so it's asked
 * even without the measurement ID and a yes starts both.
 */
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { IntentLink } from "@/components/ui/intent-link";
import { analytics, analyticsOffHere } from "@/lib/analytics";
import { isPrivatePath } from "@/lib/analyticsRedact";
import { trueReferrer } from "@/lib/cameFrom";
import { edgeCountryOnce } from "@/lib/edgeCountry";
import { isLocalDevHost } from "@/lib/localHost";
import { dropWaitingCounts, sendWaitingCounts } from "@/lib/ga4Counts";
import { GA4_ID, gaAddress } from "@/lib/ga4";
import { forgetVisit } from "@/lib/foundUs";
import { cookieAnswer, saveCookieAnswer, visitConsent } from "@/lib/visitConsent";
import { VISIT_LINKS_ON } from "@/lib/visitLinks";

type Gtag = (...args: unknown[]) => void;
type GaWindow = Window & { dataLayer?: unknown[]; gtag?: Gtag };

function start(): void {
  const w = window as GaWindow;
  if (w.gtag) return;
  w.dataLayer = w.dataLayer || [];
  // gtag reads the Arguments object itself, not an array of its items.
  // eslint-disable-next-line prefer-rest-params
  w.gtag = function gtag() { w.dataLayer!.push(arguments); };
  w.gtag("js", new Date());
  // Page views are sent below, each with its address cleaned; the automatic one would carry the raw address.
  w.gtag("config", GA4_ID, { send_page_view: false, page_location: gaAddress(window.location.href) });
  const s = document.createElement("script");
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA4_ID)}`;
  document.head.appendChild(s);
}

export function GoogleAnalytics() {
  const pathname = usePathname();
  const [state, setState] = useState<"off" | "ask" | "on">("off");
  const sent = useRef<string | null>(null);

  useEffect(() => {
    if ((!GA4_ID && !VISIT_LINKS_ON) || analyticsOffHere() || isPrivatePath(window.location.pathname)) return;
    // A local server counts nothing, as PostHog (instrumentation-client.ts), unless asked to for a check.
    const localCheck = process.env.NEXT_PUBLIC_GA4_LOCAL === "1" || process.env.NEXT_PUBLIC_POSTHOG_LOCAL === "1";
    if (isLocalDevHost(window.location.hostname) && !localCheck) return;
    const answer = cookieAnswer();
    if (answer === "no") {
      dropWaitingCounts();
      return;
    }
    if (answer === "yes") {
      setState("on");
      return;
    }
    let live = true;
    void edgeCountryOnce().then((country) => {
      const consent = visitConsent(country);
      if (live) setState(consent === "ask" ? "ask" : consent === "yes" ? "on" : "off");
    });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (!GA4_ID || state !== "on" || analyticsOffHere()) return;
    start();
    const w = window as GaWindow;
    // A page whose address is a key sends nothing, even reached inside the app after GA started: gtag's own off switch
    // holds while it's open and lifts on leaving it.
    const off = isPrivatePath(window.location.pathname);
    (window as unknown as Record<string, boolean>)[`ga-disable-${GA4_ID}`] = off;
    const address = gaAddress(window.location.href);
    if (off || sent.current === address) return;
    const referrer = sent.current ?? (document.referrer ? gaAddress(trueReferrer(document.referrer)) : undefined);
    sent.current = address;
    // Every later event (a scroll, an outbound click) carries this cleaned address too.
    w.gtag?.("set", { page_location: address, page_referrer: referrer });
    w.gtag?.("event", "page_view", { page_location: address, page_referrer: referrer, page_title: document.title });
    sendWaitingCounts();
  }, [state, pathname]);

  if (state !== "ask") return null;
  const choose = (answer: "yes" | "no") => {
    saveCookieAnswer(answer);
    if (answer === "no") {
      dropWaitingCounts();
      forgetVisit();
    } else if (VISIT_LINKS_ON) {
      analytics.keepVisit();
    }
    setState(answer === "yes" ? "on" : "off");
  };
  const plain =
    "min-h-11 border-2 border-foreground bg-card px-5 font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";
  const filled =
    "min-h-11 border-2 border-foreground bg-primary px-5 font-semibold text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";
  // Saying no is as easy as saying yes: with the switch on, both buttons are the same size and weight.
  const equal = `${plain} min-w-32`;
  return (
    <section data-notice
      aria-label="Analytics cookies"
      className="fixed inset-x-0 bottom-0 z-50 border-t-2 border-foreground bg-card px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
    >
      <div className="mx-auto flex max-w-5xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-base leading-relaxed">
          {VISIT_LINKS_ON
            ? "We use cookies to see how people find and use the site, so we can make it better."
            : "Count this visit with Google Analytics? It sets cookies so we can see how people find the site."}{" "}
          <IntentLink href="/privacy#product-analytics" className="link">
            Privacy Policy
          </IntentLink>
        </p>{" "}
        <div className="flex shrink-0 gap-2">
          <button
            type="button"
            onClick={() => choose("yes")}
            className={VISIT_LINKS_ON ? equal : filled}
          >
            {VISIT_LINKS_ON ? "OK" : "Allow"}
          </button>{" "}
          <button
            type="button"
            onClick={() => choose("no")}
            className={VISIT_LINKS_ON ? equal : plain}
          >
            No thanks
          </button>
        </div>
      </div>
    </section>
  );
}
