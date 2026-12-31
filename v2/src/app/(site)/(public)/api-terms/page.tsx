/**
 * The terms for the API (permtracker.app/v1) and the MCP server
 * (permtracker.app/mcp). They sit on top of the Terms of Service and carve
 * out what §4 of those forbids: scripted access, within the limits here.
 *
 * Legal register on purpose: no contractions, defined terms capitalised.
 */

import type { Metadata } from "next";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";

import { API_PLANS } from "@convex/lib/apiPlans";
import { SplitColumns } from "@/components/data/SplitColumns";
import { SectionIndex, type LegalSection } from "@/components/legal/SectionIndex";
import { LEGAL_DBA, LEGAL_FORM, POSTAL_ADDRESS } from "@/lib/constants/about";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import { OPEN_DATA_CREDIT } from "@/lib/openData";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { FoldCaret } from "@/components/data/Fold";
import { PagePicture } from "@/components/ui/page-picture";

const DESCRIPTION =
  "The terms for the PERM Tracker API and MCP server: keys, limits, attribution, what you may build and what you may not do with the data.";

export const metadata: Metadata = withSocialCard(
  {
    title: "API terms",
    description: DESCRIPTION,
    alternates: { canonical: "/api-terms" },
    openGraph: { ...openGraphBase, title: "API terms | PERM Tracker", description: DESCRIPTION, url: "/api-terms" },
  },
  "api-terms",
);

export const dynamic = "force-static";


/** The sections in order: the index and the headings both read this list. */
const SECTIONS: readonly LegalSection[] = [
  { id: "agreement", title: "1. Agreement" },
  { id: "keys", title: "2. API keys" },
  { id: "limits", title: "3. Limits" },
  { id: "permitted-use", title: "4. What you may do" },
  { id: "restrictions", title: "5. What you may not do" },
  { id: "the-data", title: "6. The data" },
  { id: "availability", title: "7. Availability and changes" },
  { id: "fees", title: "8. Fees" },
  { id: "suspension", title: "9. Suspension and termination" },
  { id: "liability", title: "10. Liability and indemnification" },
  { id: "changes", title: "11. Changes to these terms" },
  { id: "contact", title: "12. Contact" },
];

/**
 * One section, folded under its heading like the Terms of Service and the
 * privacy policy: every clause stays in the page, and the index above opens
 * the one a reader came for.
 */
function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <details className="legal-section group group/fold border-b-2 border-border">
      <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-4 py-4 [&::-webkit-details-marker]:hidden">
        <h2 id={id} className={`m-0 ${SECTION_TITLE}`}>
          {title}
        </h2>{" "}
        <FoldCaret />
      </summary>{" "}
      <div className="space-y-3 pb-6 leading-relaxed text-soft">{children}</div>
    </details>
  );
}

export default function ApiTermsPage() {
  const free = API_PLANS.free;
  return (
    <div className="mx-auto max-w-6xl px-4 pb-16 pt-10 sm:px-6 sm:pt-14">
      <div>
        <PagePicture name="plug" />{" "}
        <h1 className={PAGE_TITLE}>API terms</h1>{" "}
        <p className="mb-8 mt-4 text-lg text-muted-foreground">
          Effective Date: December 25, 2026
        </p>{" "}

        {/* The contents beside the text on a wide page, held in view while it scrolls; above it on a phone. */}
        <SplitColumns asideFirst sticky aside={<SectionIndex sections={SECTIONS} side />}>
        <div className="mt-6 @[56rem]:mt-0">

        <Section id="agreement" title="1. Agreement">
          <p>
            These API Terms govern your use of the PERM Tracker application programming interface at
            permtracker.app/v1 and the Model Context Protocol server at permtracker.app/mcp (together, the
            &ldquo;API&rdquo;), provided by {LEGAL_DBA}, {LEGAL_FORM} (&ldquo;we&rdquo; or &ldquo;us&rdquo;). They
            supplement the{" "}
            <Link href="/terms" className="link">
              Terms of Service
            </Link>
            , which also apply. Where the two conflict, these API Terms govern your use of the API. By making an API
            key or calling the API, you agree to them.
          </p>
        </Section>

        <Section id="keys" title="2. API keys">
          <p>
            An API key identifies your account. You are responsible for every call made with your keys. You must keep
            them confidential, send them only in a request header, and never publish them in public code, web pages or
            URLs. You may not share a key with another person or organization. If a key may have been exposed, revoke
            it in Settings and make a new one. We may revoke a key that has been published or misused.
          </p>{" "}
          <p>
            A key carries the scopes you choose when you make it, and may only be used for what they allow. A key you
            give a lifetime stops working at the end of it. When you rotate a key, the replaced key continues to work
            for 24 hours and then stops. A sandbox key (one beginning pt_test_) returns fixed sample data only; its
            answers are not records of any real case, employer or person and may not be presented as such.
          </p>
        </Section>

        <Section id="limits" title="3. Limits">
          <p>
            Each plan has limits on calls a minute, a day and a month, published on the{" "}
            <Link href="/developers" className="link">
              developers page
            </Link>
            . The Free plan currently allows {free.perMinute} calls a minute, {free.perDay.toLocaleString("en-US")} a
            day and {free.perMonth.toLocaleString("en-US")} a month. You may not use more than one account, rotate keys
            or use any other means to exceed the limits of your plan. Calls to the MCP server without a key share a
            common allowance and may be refused when it is in use.
          </p>{" "}
          <p>
            Each plan also limits the rows one export may return, the live lookups of the Department of Labor&rsquo;s
            case status your account may make in a day, and its webhook endpoints and watches. Live lookups are further
            limited across all accounts together, and may be refused when that shared allowance is used, whatever your
            plan allows. Each plan also limits how many USCIS receipt numbers your account may look up in a day, one in
            each request.
          </p>
        </Section>

        <Section id="permitted-use" title="4. What you may do">
          <p>
            You may use the API to build applications, websites, research, internal tools and AI assistant
            integrations, and to show what it returns to your users, commercially or otherwise, subject to these
            terms.
          </p>{" "}
          <p>
            Where you show results from the API, you must credit &ldquo;{OPEN_DATA_CREDIT}&rdquo; in a
            way your users can see, with a link to permtracker.app where the medium allows one. Where a result
            includes O*NET text, the credit in section 6 applies as well.
          </p>
        </Section>

        <Section id="restrictions" title="5. What you may not do">
          <ul className="list-disc space-y-2 pl-5">
            <li>
              Use the API to copy, compile or redistribute all or a substantial part of PERM Tracker&rsquo;s
              compilation as a dataset, or to build a substitute for it. The files on{" "}
              <IntentLink href="/open-data" className="link">
                Open data
              </IntentLink>{" "}
              remain available under their own licence.
            </li>{" "}
            <li>Resell, sublicense or rent access to the API, or offer it as a service under another name.</li>{" "}
            <li>
              Use results to send unsolicited communications to employers, law firms or any person named in the
              records, or to identify, profile or contact the individuals behind a case.
            </li>{" "}
            <li>
              Present an estimate from the API as a determination, prediction or statement of any government agency,
              or as legal advice.
            </li>{" "}
            <li>
              Use live lookups to walk ranges of case numbers, or to ask about case numbers you have no reason to look
              up, in order to discover filings.
            </li>{" "}
            <li>
              Look up a USCIS receipt number unless it is your own case, or its owner has asked you to check it, or use
              receipt lookups to walk ranges of numbers or to build a list of cases.
            </li>{" "}
            <li>
              Register a webhook endpoint you do not control, or one whose purpose is to make us send requests to a
              third party&rsquo;s service.
            </li>{" "}
            <li>Interfere with the API or the site, or probe, scan or test their security without our written consent.</li>
          </ul>
        </Section>

        <Section id="the-data" title="6. The data">
          <p>
            The case records come from the U.S. Department of Labor and the U.S. Department of State. As works of the
            United States Government they are not subject to copyright (17 U.S.C. §105), and nothing in these terms
            restricts them. Our selection, arrangement and presentation of them, and the estimates we compute, are
            covered by section 6 of the Terms of Service.
          </p>{" "}
          <p>
            A receipt lookup returns the last status we saw on USCIS&rsquo;s public Case Status page. It may be out of
            date, and USCIS&rsquo;s own page is the authority. Where you show it, you must show the day we checked it.
          </p>{" "}
          <p>
            Some answers carry text from the O*NET Database and O*NET OnLine by the U.S. Department of Labor,
            Employment and Training Administration (USDOL/ETA): an occupation&rsquo;s description, its core tasks and
            the name of its Job Zone. That text is used under the Creative Commons Attribution 4.0 International
            license (CC BY 4.0), and the answer&rsquo;s source field says so. Where you show it, you must credit
            O*NET and USDOL/ETA, name the license, and indicate that the text may have been modified, as our own
            pages do. O*NET is a trademark of USDOL/ETA, which has not approved, endorsed or tested any
            modification.
          </p>{" "}
          <p>
            Estimates are estimates. They describe how comparable cases have moved and are not a promise about any
            case. Nothing the API returns is legal advice.
          </p>
        </Section>

        <Section id="availability" title="7. Availability and changes">
          <p>
            The API is provided &ldquo;as is&rdquo; and &ldquo;as available&rdquo;, without any warranty and without
            any promise of uptime, accuracy or completeness. We may change, limit, suspend or discontinue any part of
            it. We will announce changes that break existing use on the developers page and, where practical, before
            they take effect. Changes that break existing use will be made in a new version of the API where
            practical.
          </p>{" "}
          <p>
            Webhooks are delivered on a best-effort basis. We sign each delivery, and you are responsible for checking
            the signature before acting on it. We retry a delivery your endpoint does not accept for up to 24 hours;
            after that we may pause the endpoint until you resume it. We keep a log of deliveries, without their
            responses, and the events a paused endpoint is waiting for, for 30 days.
          </p>
        </Section>

        <Section id="fees" title="8. Fees">
          <p>
            The Free plan is free. Until billing for paid plans opens, every account receives the Plus plan&rsquo;s
            limits and features at no charge. We will give notice on the developers page, and by email to the holders
            of active keys, before any charge applies. If we offer paid plans, their prices and terms will be shown
            before purchase and will govern them.
          </p>
        </Section>

        <Section id="suspension" title="9. Suspension and termination">
          <p>
            We may suspend or revoke your keys, or end your access to the API, at any time and for any reason,
            including if you breach these terms or the Terms of Service, or where needed to protect the API, the site,
            its users or the sources of its data. You may stop using the API at any time by revoking your keys. Sections
            5, 6 and 10 survive termination.
          </p>
        </Section>

        <Section id="liability" title="10. Liability and indemnification">
          <p>
            Sections 7 (Disclaimers), 8 (Limitation of Liability) and 10 (Indemnification) of the Terms of Service
            apply to the API and to anything you build with it.
          </p>
        </Section>

        <Section id="changes" title="11. Changes to these terms">
          <p>
            We may update these terms. The effective date above changes when we do. Using the API after an update
            means you accept the updated terms.
          </p>
        </Section>

        <Section id="contact" title="12. Contact">
          <p>
            Questions about these terms or the API:{" "}
            <a href="mailto:support@permtracker.app" className="link">
              support@permtracker.app
            </a>
            .
          </p>{" "}
          <p>Operator: {`${LEGAL_DBA}, ${LEGAL_FORM}`}.</p>{" "}
          <p>Mailing address: {POSTAL_ADDRESS}.</p>
        </Section>
        </div>
        </SplitColumns>
      </div>
    </div>
  );
}
