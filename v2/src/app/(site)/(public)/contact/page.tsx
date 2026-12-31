/**
 * Contact Page
 *
 * Contact information for PERM Tracker support.
 * Statically generated for fast loading.
 *
 */

import type { Metadata } from "next";
import { withSocialCard } from "@/lib/socialCard";
import { ArrowLeftIcon, BugIcon, ChatTextIcon, EnvelopeIcon as Mail } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import { openGraphBase } from "@/lib/openGraphBase";
import { ContactForm } from "./ContactForm";
import { PATH as SPONSOR_FINDER_PATH } from "@/lib/sponsorFinder";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import {
  BUG_REPORT_URL,
  FEATURE_REQUEST_URL,
} from "@/lib/constants/externalLinks";
import { PagePicture } from "@/components/ui/page-picture";

// Force static generation for instant loading
export const dynamic = "force-static";

export const metadata: Metadata = withSocialCard({
  title: "Contact",
  description:
    "Write to PERM Tracker about a case lookup, an email alert, your account, a figure that looks wrong, our data or a problem with the site.",
  alternates: {
    canonical: "/contact",
  },
  openGraph: {
    ...openGraphBase,
    title: "Contact PERM Tracker",
    description:
      "Write to PERM Tracker about a case lookup, an email alert, your account, a figure that looks wrong, our data or a problem with the site.",
    url: "/contact",
  },
}, "contact");

export default function ContactPage() {
  return (
    // Full width, two columns: where each kind of question goes on the left,
    // the form on the right, staying in view. Below `lg` it stacks in source
    // order, routes first and the catch-all form last.
    <div className="mx-auto w-full max-w-[1400px] px-4 py-12 sm:px-8 sm:py-16">
      <PagePicture name="email" />{" "}
      <h1 className={PAGE_TITLE}>Contact us</h1>{" "}
      <p className="mt-3 max-w-2xl text-lg text-muted-foreground">
        Questions, feature requests and bug reports all land in the same inbox.
      </p>{" "}
      <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-14">
      <div className="min-w-0">

        {/* The routes come before the form: several answer faster than a
            message does (a case question is usually answered by the case
            lookup), and the form catches the rest. */}
        <h2 className={SECTION_TITLE}>Where to send it</h2>
        <div className="mt-6 space-y-8">
          {/* Email: the page's answer, so it's on a phone's first screen. */}
          <div className="flex items-start gap-4" data-answer="">
            <div className="flex size-12 shrink-0 items-center justify-center border-2 border-border bg-primary text-primary-foreground">
              <Mail className="h-6 w-6" />
            </div>{" "}
            <div>
              <h2 className="font-heading text-lg font-bold mb-1">Email</h2>{" "}
              <p className="text-muted-foreground text-sm mb-2">
                Best for general inquiries and support requests.
              </p>{" "}
              <a
                href="mailto:support@permtracker.app"
                className="link inline-flex min-h-11 items-center"
              >
                support@permtracker.app
              </a>
            </div>
          </div>

          {/* Feature Requests */}
          <div className="flex items-start gap-4">
            <div className="flex size-12 shrink-0 items-center justify-center border-2 border-border bg-card text-foreground">
              <ChatTextIcon className="h-6 w-6" />
            </div>{" "}
            <div>
              <h2 className="font-heading text-lg font-bold mb-1">
                Feature requests and feedback
              </h2>{" "}
              <p className="text-muted-foreground text-sm mb-2">
                Have an idea for PERM Tracker? Email it. Every idea is read by
                the person who runs the site.
              </p>{" "}
              <a
                href={FEATURE_REQUEST_URL}
                className="link inline-flex min-h-11 items-center"
              >
                Email an idea
              </a>
            </div>
          </div>

          {/* Bug Reports */}
          <div className="flex items-start gap-4">
            <div className="flex size-12 shrink-0 items-center justify-center border-2 border-border bg-primary text-primary-foreground">
              <BugIcon className="h-6 w-6" />
            </div>{" "}
            <div>
              <h2 className="font-heading text-lg font-bold mb-1">
                Bug reports
              </h2>{" "}
              <p className="text-muted-foreground text-sm mb-2">
                Found something that&apos;s not working right? Report it here.
              </p>{" "}
              <a
                href={BUG_REPORT_URL}
                className="link inline-flex min-h-11 items-center"
              >
                Report a bug
              </a>
            </div>
          </div>
        </div>

        {/* Response time */}
        <div className="mt-12 bg-tint p-6 border-2 border-black shadow-hard-sm">
          <h3 className="font-heading text-lg font-bold mb-2">Response time</h3>{" "}
          <p className="text-muted-foreground">
            We typically answer within 24 to 48 hours on business days. If it&apos;s
            urgent and about a case deadline, put &quot;URGENT&quot; in the subject
            line.
          </p>
        </div>

      </div>

      {/* The form, in its own column: everything on the left says where a
          question goes, and this is the catch-all for the ones that do not
          have a better route. Sticky on desktop so it is in reach from any of
          the routes; a normal block below `lg`. */}
      <div className="min-w-0 lg:sticky lg:top-24 lg:self-start">
        <div className="bg-tint p-6 sm:p-8">
          <h2 className={SECTION_TITLE}>
            Or write to us here
          </h2>{" "}
          <p className="mt-2 text-muted-foreground">
            Goes to the same inbox as the address above. No account needed.
          </p>{" "}
          {/* People abroad write here asking us for a job and a visa (Oct 17
              2026, a truck driver). Say what we are before they type. */}
          <p className="mt-3 border-l-2 border-border pl-3 text-muted-foreground">
            PERM Tracker isn&apos;t an employer, so it can&apos;t offer jobs or sponsor visas. To find employers that
            file green card cases for your kind of job, use{" "}
            <Link href={SPONSOR_FINDER_PATH} className="link">
              Find a sponsor
            </Link>
            .
          </p>{" "}
          <div className="mt-6">
            <ContactForm />
          </div>
        </div>
      </div>
      </div>

      {/* Back link */}
      <div className="mt-10 text-center">
        <IntentLink
          href="/"
          className="inline-flex min-h-11 items-center gap-1.5 underline-offset-4 hover:underline text-muted-foreground text-sm"
        >
          <ArrowLeftIcon aria-hidden="true" weight="bold" className="size-4" />
          Back to Home
        </IntentLink>
      </div>
    </div>
  );
}
