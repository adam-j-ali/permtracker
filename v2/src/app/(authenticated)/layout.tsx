/**
 * Authenticated Layout
 * Wraps all authenticated pages (Dashboard, Cases, Calendar, etc.)
 *
 * Features:
 * - Header with navigation
 * - Footer with links
 * - Dot pattern background (30% opacity)
 * - Min-height screen with flex layout
 * - Container padding
 * - The session's keeper: the idle sign-out, its warning and the signing-out box
 */

import Header from "@/components/layout/Header";
import DeletionBanner from "@/components/layout/DeletionBanner";
import ReengagementBanner from "@/components/layout/ReengagementBanner";
import PolicyConsentBanner from "@/components/layout/PolicyConsentBanner";
import AudienceBanner from "@/components/layout/AudienceBanner";
import { TeamStrip } from "@/components/layout/TeamStrip";
import Footer from "@/components/layout/Footer";
import { SessionKeeper } from "@/components/session/SessionKeeper";
import { WhileSignedIn } from "@/components/session/WhileSignedIn";
import { ChatWidgetConnected } from "@/components/chat/ChatWidgetConnected";
import { DataClearance } from "@/components/security/DataClearance";
import { PrivacyMask } from "@/components/security/PrivacyMask";
import { PendingTermsHandler } from "@/components/auth/PendingTermsHandler";
import { LoginTracker } from "@/components/auth/LoginTracker";
import { KeepCarriedRecord } from "@/components/auth/KeepCarriedRecord";
import { WarmAppQueries } from "@/components/app/WarmAppQueries";
import { OnboardingProvider } from "@/components/onboarding/OnboardingProvider";
import { AppReviewAsk } from "@/components/reviews/AppReviewAsk";
import { OnboardingWizardGate } from "@/components/onboarding/OnboardingWizardGate";
import { OnboardingTourWrapper } from "@/components/onboarding/OnboardingTourWrapper";
import { SentryUserContext } from "@/components/layout/SentryUserContext";
import { SentryClientInit } from "@/components/layout/SentryClientInit";
import { ServiceWorkerRegistration } from "@/components/pwa";
import { AppBadge } from "@/components/pwa/AppBadge";
import { ConvexProviders } from "@/app/providers";
import { FirstReadsProvider } from "@/components/app/FirstReads";
import { readFirstScreen } from "@/lib/firstReads";
import { easternYear } from "@/lib/time";
import { api } from "@convex/_generated/api";
import { ConvexAuthNextjsServerProvider } from "@convex-dev/auth/nextjs/server";

const NOTICES_DEADLINE_MS = 400;

export default function AuthenticatedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // What the banners over the page read, so one that applies is in the first HTML instead of pushing the page when it
  // arrives. No Suspense over it: the page waits, briefly, and past that the browser asks as before.
  const notices = readFirstScreen({ managing: [api.policyConsent.myStatus], waiting: [api.policyConsent.myStatus] }, {}, NOTICES_DEADLINE_MS);
  return (
    // Scoped here from the root layout: this is the tree that talks to
    // Convex, so this is where the cookie read belongs. See src/app/layout.tsx.
    <ConvexAuthNextjsServerProvider>
    <ConvexProviders>
      {/* Sentry client: explicit captureError() and the stale-deploy reload. It records no replay. */}
      <SentryClientInit />

      {/* Register unified service worker (caching + push) */}
      <ServiceWorkerRegistration />

      {/* The idle sign-out and its warning, and a session ended elsewhere */}
      <SessionKeeper />

      {/* Everything of the account, off the screen at once when they leave */}
      <WhileSignedIn>
      {/* The privacy mask for screen sharing (src/lib/privacyMask.ts): the account's saved switch, the shortcut, the
          plain tab title and the note while it's on. The root layout's boot script masks a reload before it paints. */}
      <PrivacyMask />

      {/* Sentry user context for the error reports above. */}
      <SentryUserContext />

      {/* The unread count on the installed app's icon. */}
      <AppBadge />

      {/* Handle pending terms acceptance from Google OAuth redirect */}
      <PendingTermsHandler />

      {/* A case carried from "Add to my cases" outlasts its address. */}
      <KeepCarriedRecord />

      {/* Record login once per browser session (covers all auth flows) */}
      <LoginTracker />

      {/* The main pages' data, kept subscribed so moving between them is instant. */}
      <WarmAppQueries />

      {/* Onboarding: wizard + tour + checklist state management */}
      <OnboardingProvider>
        {/* Blocking onboarding wizard modal (shown for new users) */}
        <OnboardingWizardGate />

      <div className="relative flex min-h-svh flex-col bg-background">
        {/* Skip link for keyboard users */}
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground focus:outline-none focus:shadow-hard-sm"
        >
          Skip to main content
        </a>

        {/* Header */}
        <Header />

        {/* Deletion warning banner (shown when account has scheduled deletion) */}
        <DeletionBanner />

        <FirstReadsProvider reads={notices}>
          {/* A policy change that needs this account's consent (convex/policyConsent.ts); hidden until one does */}
          <PolicyConsentBanner />

        {/* Weekly-summary paused banner (shown after inactivity auto-pause) */}
        <ReengagementBanner />

          {/* Who the app is for, shown to accounts waiting on their own case or that chose Other */}
          <AudienceBanner />
        </FirstReadsProvider>

        {/* Whose cases are open, for someone on a firm's team */}
        <TeamStrip />

        {/* Main content - grows to fill space */}
        <main
          id="main-content"
          // break-words: a long unbroken name, URL or note wraps inside its box
          // instead of pushing past it.
          // A screen tall from the first paint: with a page still loading, the footer stood in view and was pushed away.
          className="relative mx-auto min-h-[calc(100svh-var(--site-header-h))] w-full max-w-[1400px] flex-1 px-4 py-6 break-words sm:px-8 print:min-h-0"
          tabIndex={-1}
        >
          {/* No keyed page transition: it faded the loading skeleton, not the
              page, and remounted everything on each click. */}
          {children}
        </main>

        {/* Footer */}
        <Footer year={easternYear()} audience="app" />

        {/* "How would you rate PERM Tracker?", bottom right, after good news or a third day of use (lib/reviews/whenToAsk) */}
        <AppReviewAsk />

        {/* Chat Widget */}
        <ChatWidgetConnected />

        {/* Turnstile for the data routes behind Cloudflare's browser check (the case page's cards read them). */}
        <DataClearance />
      </div>

        {/* Multi-page product tour (renders null, manages Driver.js) */}
        <OnboardingTourWrapper />
      </OnboardingProvider>
      </WhileSignedIn>
    </ConvexProviders>
    </ConvexAuthNextjsServerProvider>
  );
}
