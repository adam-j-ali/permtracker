"use client";

import { Fragment } from "react";
import { IntentLink } from "@/components/ui/intent-link";
import { usePathname } from "next/navigation";
import { consulateBoxLinks } from "@/lib/stageLinks";
import { BulletinAlertForm } from "./BulletinAlertForm";
import { cn } from "@/lib/utils";
import { CARD_TITLE } from "@/lib/pageTitle";

/**
 * The closing boxes for the steps that aren't a case number (Nov 26 2026: every data page ended asking for a PERM
 * case): the visa bulletin's email alert on the green card line's pages, and the consulates' own pages for the steps
 * abroad. The PERM, DOL and USCIS receipt boxes are CaseNextStep and ReceiptNextStep.
 */
export function BulletinNextStep({ className }: { className?: string }) {
  // The form is its own box, with its own heading ("Email me when my cutoff moves").
  return (
    <section aria-label="Visa bulletin alert" className={className}>
      <BulletinAlertForm source="data-page-end" short />
    </section>
  );
}

export function ConsulateNextStep({ className }: { className?: string }) {
  const links = consulateBoxLinks(usePathname() ?? "");
  return (
    <section data-next-step aria-label="Consulates and the National Visa Center" className={cn("object p-5 sm:p-6", className)}>
      <h2 className={`text-balance ${CARD_TITLE}`}>Waiting on a visa interview?</h2>{" "}
      <p className="mt-2 text-base leading-relaxed">
        Each consulate&apos;s wait for an interview, what people who had theirs report, and the National Visa
        Center&apos;s own backlog.
      </p>{" "}
      <ul className="mt-4 flex flex-col gap-3 text-base sm:flex-row sm:gap-8">
        {links.map((l) => (
          <Fragment key={l.href}>
            {" "}
            <li>
              <IntentLink href={l.href} className="link font-bold inline-flex min-h-11 items-center">
                {l.label}
              </IntentLink>
            </li>
          </Fragment>
        ))}
      </ul>
    </section>
  );
}
