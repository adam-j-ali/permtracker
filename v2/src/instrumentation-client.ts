/**
 * Next.js client-side instrumentation, runs once, before the app hydrates.
 *
 * Next.js loads exactly ONE `instrumentation-client` file, and because this app
 * lives under `src/`, it must be THIS file (`src/instrumentation-client.ts`);
 * a root-level `instrumentation-client.ts` is silently ignored. (A second
 * copy is how PostHog analytics once went offline: a bot-check library added
 * its own file and one of the two was dropped. Never add another.)
 *
 * The initializer is wrapped in try/catch so a failure never breaks the
 * client module's side-effect import.
 */

import posthog from "posthog-js";
import { config as zodConfig } from "zod/v4/core";

import {
  analytics,
  holdUntilStarted,
  isAnalyticsOff,
  isGpcEnabled,
  releaseHeld,
} from "@/lib/analytics";
import { restoreReferrer } from "@/lib/cameFrom";
import { edgeCountryOnce } from "@/lib/edgeCountry";
import { chunkDiagnostics, isMissingModule } from "@/components/error/recovery";
import {
  fromBrowserExtension,
  fromExtensionMessage,
  fromInjectedBridge,
  fromInjectedPageScript,
  framelessStackOverflowOnChromeIos,
  fromServiceWorkerRegister,
} from "@/lib/exceptionNoise";
import {
  carriesClientLinkKey,
  carriesEmailedCode,
  isFieldFocusClick,
  isLinkedSearchMiss,
  isPrivatePageEvent,
  isPrivatePath,
  isAppPath,
  maskReplayAttribute,
  redactAddress,
  redactEventAddresses,
  scrubClickEvent,
  scrubSnapshotEvent,
} from "@/lib/analyticsRedact";
import { droppedForAllowance, tagSampleRate } from "@/lib/analyticsSample";
import { guardDomAgainstTranslators } from "@/lib/translateSafeDom";
import { guardStorage } from "@/lib/storageGuard";
import { isLocalDevHost } from "@/lib/localHost";
import { inOwnFrame } from "@/lib/ownFrame";
import { listenForInstallPrompt } from "@/lib/pwa/installPrompt";

// The live site's security policy has no 'unsafe-eval', so zod must not
// compile parsers with new Function: its probe would be refused and log a
// policy error on every page with a form. It falls back correctly either way;
// this skips the probe. Schemas read the flag when they are built, and this
// file runs before any app module loads.
zodConfig({ jitless: true });

// A browser blocking this site's storage throws on reading it, and the sign-in
// pages' auth library reads it while rendering: an in-memory store stands in
// for this page, and those pages say why sign-in can't stick (src/lib/storageGuard.ts).
const storageGuarded = typeof window !== "undefined" ? guardStorage(window) : { local: false, session: false };

// A page the browser has translated must not drop to the error screen when
// React updates it (src/lib/translateSafeDom.ts). It runs before hydration,
// and the first time the guard steps in on a page it's counted, never the text.
if (typeof Node === "function") {
  let counted = false;
  guardDomAgainstTranslators(Node.prototype, (op) => {
    if (counted) return;
    counted = true;
    analytics.capture("dom_guard_stepped_in", { op, lang: navigator.language || null });
  });
}

// The browser's install prompt fires once per page load and can come before React hydrates: it's held from here
// for the "PERM Tracker app" page and Settings (src/lib/pwa/installPrompt.ts). An install, from our button or the
// browser's own menu, is counted once.
if (typeof window !== "undefined") {
  listenForInstallPrompt(window, () => analytics.capture("app_installed", {}));
}

// ---------------------------------------------------------------------------
// PostHog — product analytics + client exception capture.
// Events are sent via the /ingest reverse proxy (next.config.ts rewrites) to
// reduce ad-blocker interference.
// ---------------------------------------------------------------------------
const posthogKey = process.env.NEXT_PUBLIC_POSTHOG_KEY;

function startPostHog(key: string, country: string | null): void {
  try {
    // Honor Global Privacy Control (GPC). When the browser advertises a GPC
    // signal, nothing is sent to PostHog at all: analytics, exceptions and
    // replay. Enforced in before_send below, because in "on_reject" mode an
    // opt-out only falls back to cookie-free counting. Disclosed in the
    // Privacy Policy (§7, §15).
    const gpcEnabled = isGpcEnabled();
    // A live embed shown on one of our own pages isn't a page anyone went to (src/lib/ownFrame.ts).
    const ownFrame = inOwnFrame();

    posthog.init(key, {
      api_host: "/ingest",
      ui_host: "https://us.posthog.com",
      // Pin PostHog SDK defaults to this date to prevent behavior changes from SDK updates
      defaults: "2026-01-30",
      capture_exceptions: true,
      // Field Core Web Vitals (LCP/CLS/FCP/INP), kept with the rest of the
      // analytics and loaded with no extra script.
      // network_timing off: a replay never carries the addresses of the page's requests.
      capture_performance: { web_vitals: true, network_timing: false },
      // Page leaves aren't sent, and web vitals, clicks and two "came into view" events come from a share of page
      // loads (src/lib/analyticsSample.ts): the period's events ran past PostHog's free million (Nov 4, Dec 1 2026).
      capture_pageleave: false,
      // COOKIE-FREE UNLESS SIGNED IN. Consent starts pending and
      // pending counts as a rejection, so everyone is counted with PostHog's
      // daily-salted server hash and nothing is written to the browser. A
      // signed-in account switches to persistence through
      // analytics.consentForAccount() (LoginTracker); sign-out's reset()
      // clears it again. Requires the project's cookieless_server_hash_mode
      // set to 2 (stateful), or PostHog drops these events.
      cookieless_mode: "on_reject",
      opt_out_capturing_by_default: true,
      // SESSION REPLAY IS OFF, EVERYWHERE. The Privacy Policy and the Terms say so, and
      // session-replay-off.test.ts holds the code to them: recording is disabled here and
      // nothing in the app starts one. Two more reasons it never ran on public pages:
      //   1. PERF. The public layout renders a full-viewport animated canvas, and capturing
      //      a canvas is a GPU readback on the main thread every frame.
      //   2. PRIVACY. /perm-case-status renders a real case number, employer and job title
      //      as on-screen text. The case number is stripped from every event's address
      //      (redactEventAddresses below) so a person is never linked to an application,
      //      and a replay of that page would put it straight back.
      // The masks stay as the second lock: a recording started by any future path would
      // still carry no typed input and no text.
      disable_session_recording: true,
      session_recording: {
        maskAllInputs: true,
        maskTextSelector: "*",
        // Links keep their path without private parameters or identifiers; labels (aria-label, title, data-*) are masked.
        maskAttributeFn: (name: string, value: string) => maskReplayAttribute(name, value),
        // Left readable so before_send can scrub each recording event too (scrubSnapshotEvent); requests are still gzipped.
        compress_events: false,
        recordHeaders: false,
        recordBody: false,
        maskCapturedNetworkRequestFn: (request) => ({ ...request, name: redactAddress(request.name) }),
      },
      // Console lines can carry an address or an error's data: never in a replay.
      enable_recording_console_log: false,
      // SURVEYS OFF. The Surveys product is not enabled on this project, yet
      // without this posthog-js fetches /ingest/static/<version>/surveys.js
      // (34 KB, 83% unused) on every page load. `disable_surveys` is the
      // SDK's own switch for the whole module
      // (@posthog/types: "disable all surveys functionality", default false).
      // Turn it back on here if a survey is ever built.
      disable_surveys: true,
      debug: process.env.NODE_ENV === "development",
      before_send: (event) => {
        if (!event) return event;

        // GPC, and staff browsers switched off by analytics.optOut(): send
        // nothing. Read on every event, so an opt-out mid-session applies at
        // once.
        if (gpcEnabled || isAnalyticsOff()) return null;
        if (ownFrame && event.event === "$pageview") return null;
        // A recruitment record shared by link: its address is the key, and it shows a client's applicants.
        if (isPrivatePageEvent(event)) return null;
        // A missed search's words go only from a browser no account is tied to, as the Privacy Policy promises.
        if (isLinkedSearchMiss(event)) return null;
        // A replay event: only from the signed-in app's pages, and scrubbed of identifiers, labels and private
        // parameters before it leaves (the app's layout starts and stops the recording; this is the second lock).
        if (event.event === "$snapshot") {
          if (!isAppPath(window.location.pathname)) return null;
          scrubSnapshotEvent(event);
          return event;
        }

        // Case numbers never leave for a third party, on ANY event.
        //
        // /perm-case-status carries the looked-up case in `?case=` so a
        // result is shareable and bookmarkable, which means posthog-js would
        // otherwise put a real government case number in $current_url on
        // every autocaptured pageview, pageleave and click. That number
        // resolves to an employer and a job title, so joined to a PostHog
        // person it links an identified visitor to a specific application.
        //
        // Redacted here rather than on the page because $current_url is read
        // from window.location by the SDK: there is no page-local hook. The
        // event still carries the path, so the page is still measurable.
        // A click that only focused a field or opened a dropdown: its change event says what was chosen.
        if (isFieldFocusClick(event)) return null;
        // Page leaves (in case the SDK sends one anyway), and the page loads outside each sampled kind's share.
        if (droppedForAllowance(event)) return null;
        // A sampled event says one in how many was sent, so a count multiplies back.
        tagSampleRate(event);

        redactEventAddresses(event);
        // Past Cloudflare's browser check the browser names us as the place the visit came from.
        restoreReferrer(event.properties);
        // A click's own text and attributes: none from the signed-in app (it can show
        // a client's name), and no case or receipt numbers or addresses from anywhere.
        scrubClickEvent(event.properties);

        // The country Cloudflare reported (see edgeCountry). Signed-in events
        // also get PostHog's own lookup, which agrees with it.
        if (country && event.properties && !event.properties.$geoip_country_code) {
          event.properties.$geoip_country_code = country;
        }

        if (event.event === "$exception") {
          // Build a single string from all exception message sources for filtering.
          // PostHog stores messages in $exception_message AND/OR $exception_list[].value
          const exList = event.properties?.$exception_list as
            | Array<{ value?: string }>
            | undefined;
          const msg = [
            event.properties?.$exception_message || "",
            ...(exList || []).map((e) => e.value || ""),
          ].join(" ");

          // The missing-module crash carries what it needs to be read (see
          // chunkDiagnostics): uncaught ones arrive here, caught ones through
          // reportCaughtError, which has already attached it.
          if (isMissingModule(msg) && event.properties && !("chunks" in event.properties)) {
            event.properties.chunks = chunkDiagnostics();
          }

          // Stale deployment — normal during deploys, error boundaries reload the page
          if (
            msg.includes("Server Action") &&
            msg.includes("was not found on the server")
          ) {
            return null;
          }
          // Browser extension parsing JSON-LD structured data (not app code)
          if (msg.includes("@context") && msg.includes("toLowerCase")) {
            return null;
          }
          // Browser extension mutating DOM → React reconciler fails (not app code)
          if (
            (msg.includes("insertBefore") || msg.includes("removeChild")) &&
            msg.includes("not a child")
          ) {
            return null;
          }
          // Network/deploy: chunk load failures, timeouts, stale hashes
          if (/ChunkLoadError|Loading chunk.*failed/i.test(msg)) {
            return null;
          }
          if (/^(Load failed|Failed to fetch)$/i.test(msg.trim())) {
            return null;
          }
          // PostHog session recorder internal bugs (not our code)
          if (msg.includes("bufferBelongsToIframe")) {
            return null;
          }
          if (msg.includes("Called on script loaded before session recording is available")) {
            return null;
          }
          // Transient ServiceWorker registration failures (network, page navigation aborts)
          if (/Failed to register a ServiceWorker/i.test(msg)) {
            return null;
          }
          if (/AbortError.*ServiceWorker|ServiceWorker.*aborted|Operation has been aborted/i.test(msg)) {
            return null;
          }
          // PostHog's exception capture keeps ONE noise filter list, here,
          // not two hand-synced copies.
          // Layout thrash the browser recovers from on its own.
          if (/ResizeObserver loop/i.test(msg)) return null;
          // Network flake, including iOS auth-token refresh on suspend/resume.
          if (/NetworkError|Network request failed/i.test(msg)) return null;
          // A browser extension's own script, not app code.
          if (/chrome-extension:\/\/|moz-extension:\/\//i.test(msg)) return null;
          // Auth transients during token refresh — expected, not a defect.
          if (/not authenticated|User profile not found/i.test(msg)) return null;
          // Stale-deployment Server Action hashes (StaleDeploymentReload
          // handles the UX; the error itself is noise).
          if (msg.includes("UnrecognizedActionError")) return null;
          // React reconciler errors from extensions mutating the DOM.
          if (/Minified React error #(418|423|425)\b/.test(msg)) return null;
          // Measured, none of it ours: Zalo's in-app browser calling its own
          // bridge (the largest share), Android WebView
          // bridges, Safari failing to fetch sw.js, opaque cross-origin
          // "Script error.", and a browser refusing service-worker
          // registration ("Rejected", thrown inside register()).
          if (/zaloJSV2/.test(msg)) return null;
          // Microsoft's link scanner (Outlook Safe Links) opening a page in its
          // own browser; its bridge rejects with this. Seen Oct 2 2026 on three
          // pages within two seconds, the shape of a scan, not a visitor.
          if (/Object Not Found Matching Id:\d+, MethodName:/.test(msg)) return null;
          if (/Java exception was raised during method invocation/.test(msg)) return null;
          if (/Script \S*sw\.js load failed/.test(msg)) return null;
          if (/^\s*Script error\.?\s*$/.test(msg)) return null;
          if (fromServiceWorkerRegister(event.properties, msg)) return null;
          // A crypto wallet's or an app's in-app browser calling its own bridge.
          if (fromInjectedBridge(msg)) return null;
          // Chrome for iPhone's own Translate and form scripts.
          if (fromInjectedPageScript(event.properties, navigator.userAgent)) return null;
          // The same Translate script overflowing, filed with no frame at all (Chrome 150 on).
          if (framelessStackOverflowOnChromeIos(event.properties, msg, navigator.userAgent)) return null;
          // A browser extension's own script, with no frame of ours.
          if (fromBrowserExtension(event.properties)) return null;
          // An extension's API or variables named in the message (Mobile Safari sends no stack).
          if (fromExtensionMessage(msg)) return null;
        }
        return event;
      },
    });
  } catch (error) {
    // Privacy-mode browsers (storage blocked) or strict CSP can throw on init.
    // Swallow so analytics failure never breaks the client module import.
    console.warn(
      "[instrumentation-client] PostHog init failed:",
      error instanceof Error ? error.message : String(error),
    );
  }
}

// Local test runs (the dev server, a local production build) don't count as
// visits: they had been sending about 180 pageviews a week to the live project.
const onLocalHost =
  typeof window !== "undefined" &&
  isLocalDevHost(window.location.hostname) &&
  process.env.NEXT_PUBLIC_POSTHOG_LOCAL !== "1";

// A recruitment record shared by link (src/app/share): its address is the link's key, so PostHog never starts on
// one, not even for its flags request, which sends the page's address and passes no before_send. This file runs
// once per full page load, and the page links out with plain links, so the next page starts PostHog afresh.
// A client's invitation to a shared case carries its key after the `#` (and, through sign-in, in `next`): the same. So does a code its email's button brought.
const onPrivatePage =
  typeof window !== "undefined" &&
  (isPrivatePath(window.location.pathname) || carriesClientLinkKey(window.location.href) || carriesEmailedCode(window.location.href));

if (posthogKey && !onLocalHost && !onPrivatePage) {
  // Calls the app makes before PostHog is up are held, then replayed.
  holdUntilStarted();
  // Held with the rest until PostHog is up, then sent: how often a browser
  // blocking this site's storage reaches us (storageGuard above).
  if (storageGuarded.local || storageGuarded.session) {
    analytics.capture("storage_guard_stepped_in", storageGuarded);
  }
  void edgeCountryOnce()
    .then((country) => startPostHog(posthogKey, country))
    .finally(releaseHeld);
} else if (process.env.NODE_ENV === "development") {
  console.warn(
    "[PostHog] NEXT_PUBLIC_POSTHOG_KEY is not set. Analytics disabled."
  );
}
