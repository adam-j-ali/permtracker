"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { UserCheckIcon, WarningIcon, XIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import { analytics } from "@/lib/analytics";
import { handleOperationError } from "@/lib/errors";
import { audienceOf, OWN_CASE_ROLE } from "@/lib/audience";

/**
 * Caution tape at the top of the signed-in app for an account that doesn't file cases: the app is theirs too, and
 * their own case goes in here, with or without the employer's name, its email alerts on the dashboard. It replaced
 * the box that had stood in front of the sign-up form (Oct 26 2026): nobody is turned away before an account, and
 * nobody is sent out of the app after it. Until Nov 25 2026 it said the app was for people who file cases and
 * pointed to the public case lookup; it now keeps them here.
 *
 * Shown to accounts that said they're waiting on their own case or chose Other, and to accounts made since setup
 * began asking the question (Oct 6 2026) that skipped it: the 11 that skipped it by Oct 26 were all individuals.
 * An attorney, paralegal, HR team or employer never sees it, and neither does an older account that gave no role
 * (most of those are firms). Closing it is remembered in this browser for this account; a practice role in
 * Settings removes it everywhere.
 *
 * The tape is fixed black and lime in both themes, like the header and the footer.
 */

const TAPE: React.CSSProperties = {
  backgroundImage: "repeating-linear-gradient(45deg, #000 0 9px, #2ECC40 9px 18px)",
};

const KEY = "pt-audience-banner-closed:";

/** Setup has asked who an account is for since Oct 6 2026; a newer account without a role skipped the question. */
export const ROLE_ASKED_FROM = Date.parse("2026-10-06T00:00:00-04:00");

/**
 * Who sees the banner: only a newer account that never gave a role, so it can say which side it's on. Someone waiting
 * on their own case, or who chose Other, already has the dashboard built for them (src/lib/dashboardOrder.ts), so the
 * banner would only send them to the case manager's form; and the roles that file cases never needed it.
 */
export function showsAudienceBanner(profile: { jobTitle?: string; createdAt?: number; _creationTime: number }): boolean {
  const audience = audienceOf(profile.jobTitle);
  return audience === "unstated" && (profile.createdAt ?? profile._creationTime) >= ROLE_ASKED_FROM;
}

export function AudienceBannerView({ onClose, onOwnCase }: { onClose: () => void; onOwnCase: () => void | Promise<void> }) {
  return (
    <section aria-label="Who this app is for" className="relative z-10 border-b-2 border-border bg-card">
      <div className="h-2 border-b-2 border-border" style={TAPE} aria-hidden="true" />
      <div className="mx-auto flex max-w-[1400px] items-start gap-3 px-4 py-3 sm:items-center sm:px-8">
        <span
          aria-hidden="true"
          className="mt-0.5 flex size-9 shrink-0 items-center justify-center border-2 border-border bg-black sm:mt-0"
        >
          <WarningIcon size={20} weight="fill" className="text-[#2ECC40]" />
        </span>{" "}
        <div className="min-w-0 flex-1 sm:flex sm:items-center sm:justify-between sm:gap-6">
          <div className="min-w-0">
            <p className="font-heading text-base font-bold leading-snug">Waiting on your own case?</p>{" "}
            <p className="mt-0.5 text-sm leading-snug text-soft">
              Say so, and your dashboard puts your case, your receipts and your alerts first.
            </p>
          </div>{" "}
          <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 sm:mt-0 sm:shrink-0">
            <button
              type="button"
              onClick={onOwnCase}
              className="inline-flex min-h-11 items-center gap-2 border-2 border-border bg-primary px-3.5 font-heading text-sm font-bold text-black"
            >
              <UserCheckIcon size={15} weight="bold" aria-hidden="true" />
              Yes, my own case
            </button>{" "}
            <Link href="/settings#role" className="link inline-flex min-h-11 items-center text-sm font-semibold">
              I file cases
            </Link>
          </div>
        </div>{" "}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close this notice"
          className="-mr-2 -mt-1 inline-flex size-11 shrink-0 items-center justify-center text-soft hover:text-foreground sm:mt-0"
        >
          <XIcon size={18} weight="bold" aria-hidden="true" />
        </button>
      </div>
      <div className="h-2 border-t-2 border-border" style={TAPE} aria-hidden="true" />
    </section>
  );
}

export default function AudienceBanner() {
  const profile = useQuery(api.users.currentUserProfile, {});
  const saveRole = useMutation(api.onboarding.saveOnboardingRole);
  // null until this browser's storage is read, so a closed banner never flashes on load.
  const [closed, setClosed] = useState<boolean | null>(null);
  const id = profile?._id;

  useEffect(() => {
    if (!id) return;
    let value = false;
    try {
      value = window.localStorage.getItem(KEY + id) === "1";
    } catch {
      // Storage refused (a private window): the banner shows, and closing it lasts the visit.
    }
    setClosed(value);
  }, [id]);

  if (!profile || closed !== false || !showsAudienceBanner(profile)) return null;

  const close = () => {
    setClosed(true);
    analytics.capture("audience_banner_closed");
    try {
      window.localStorage.setItem(KEY + profile._id, "1");
    } catch {
      // See above.
    }
  };

  // Answering here records the role setup would have, so the dashboard turns to the waiting side at once.
  const ownCase = async () => {
    analytics.capture("audience_banner_taken", { door: "own_case" });
    try {
      await saveRole({ role: OWN_CASE_ROLE });
      close();
    } catch (error) {
      handleOperationError(error, { userMessage: "Couldn’t save that. Try again, or choose it in Settings." });
    }
  };

  return <AudienceBannerView onClose={close} onOwnCase={ownCase} />;
}
