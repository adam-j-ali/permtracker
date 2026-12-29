import { PhonePart } from "@/components/ui/phone-part";
import type { Metadata } from "next";
import { withSocialCard } from "@/lib/socialCard";

import { StakesSection, SecuritySection, CTASection } from "@/components/home";
import { AttorneyFilmBand } from "@/components/home/AttorneyFilmBand";
import { AttorneyHero } from "@/components/home/AttorneyHero";
import { AttorneyTour } from "@/components/home/AttorneyTour";
import { CaseListCheckBand } from "@/components/home/CaseListCheckBand";
import { FirmSiteSection } from "@/components/home/FirmSiteSection";
import { JobLookupBand } from "@/components/home/JobLookupBand";
import { SectionDivider } from "@/components/home/SectionDivider";
import { openGraphBase } from "@/lib/openGraphBase";
import { GuidesFor } from "@/components/content/GuidesFor";

/**
 * The practitioner pitch, on its own page: the film, the app itself, page by page, then
 * the stakes and the security table, addressed to attorneys and paralegals.
 * The homepage leads with the person waiting on a case and links here.
 *
 * Prerendered, with a day's window: the job lookup band prints the busiest
 * occupation codes from DOL's files (JobLookupBand), and with no window the
 * page kept the figures it was built with until the next release.
 */
export const revalidate = 86400;

export const metadata: Metadata = withSocialCard({
  title: "Free PERM Case Management App for Attorneys",
  description:
    "Enter a case's dates once and every PERM deadline, filing window and wage expiration is worked out, with reminders. Free for attorneys and paralegals.",
  alternates: {
    canonical: "/for-attorneys",
  },
  openGraph: {
    ...openGraphBase,
    title: "Free PERM Case Management App for Attorneys | PERM Tracker",
    description:
      "Enter a case's dates once and every PERM deadline, filing window and wage expiration is worked out, with reminders. Free for attorneys and paralegals.",
    url: "/for-attorneys",
  },
}, "for-attorneys");

export default function ForAttorneysPage() {
  return (
    <>
      <AttorneyHero />
      <CaseListCheckBand />
      <AttorneyFilmBand />
      <AttorneyTour />
      {/* What DOL calls a job, for the person preparing the case: moved here from the homepage (Dec 2 2026), which
          leads with the steps people wait on. */}
      <JobLookupBand />
      <PhonePart title="Put PERM Tracker on your firm's site" className="max-sm:px-4">
        <FirmSiteSection />
      </PhonePart>
      <PhonePart title="What a missed deadline costs" className="max-sm:px-4">
        <StakesSection />
      </PhonePart>
      {/* Stepped seams between the grey stakes, the ink security band and the
          lime close (round 2: the original's dividers). */}
      <SectionDivider kind="ledger" above="var(--muted)" fill="#141414" />
      <PhonePart title="Your client data, protected" className="dark max-sm:bg-[#141414] max-sm:px-4 max-sm:text-foreground">
        <SecuritySection />
      </PhonePart>
      <SectionDivider kind="notch" above="#141414" fill="var(--primary)" />
      <div className="mx-auto max-w-3xl px-4 pb-10 sm:px-8">
        <GuidesFor page="/for-attorneys" />
      </div>{" "}
      <CTASection lead="app" />
    </>
  );
}
