"use client";

import { Fragment } from "react";
import Link from "next/link";
import { useQuery } from "convex/react";
import { ArrowRightIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { postNameFromSlug } from "@convex/lib/consularReport";
import { formatCaseStatus } from "@convex/lib/notificationHelpers";
import { KeepWhole } from "@/components/ui/keep-whole";
import { officeByCode, officeHref, officePlace } from "@/lib/uscisOffices";
import { CARD_TITLE } from "@/lib/pageTitle";

/** The groups a case waits in by where it's handled, each with its public page: its USCIS office and its consulate. */
export function placesOf(c: { caseBasis?: string | null; i485FieldOffice?: string | null; consularPost?: string | null }): { href: string; words: string }[] {
  // A case on another USCIS form (an N-600) keeps its office to date it alone: no office page is its.
  const office = c.i485FieldOffice && c.caseBasis !== "other" ? officeByCode(c.i485FieldOffice) : undefined;
  const officePage = office ? officeHref(office.code) : null;
  return [
    ...(office && officePage ? [{ href: officePage, words: `Everyone waiting at ${officePlace(office)}` }] : []),
    ...(c.consularPost ? [{ href: `/consular-posts/${c.consularPost}`, words: `Everyone waiting at the consulate in ${postNameFromSlug(c.consularPost)}` }] : []),
  ];
}

/**
 * On a firm's case: its other cases that are possibly the same person's (convex/lib/possibleMatches.ts), and the
 * groups this case waits in. Only for the firm to open and judge; nothing here links or changes a case.
 */
export function PersonCasesCard({ caseId, caseData }: { caseId: Id<"cases">; caseData: { caseBasis?: string | null; i485FieldOffice?: string | null; consularPost?: string | null } }) {
  const found = useQuery(api.households.possibleOthers, { caseId });
  const matches = found?.matches ?? [];
  const places = placesOf(caseData);
  if (matches.length === 0 && places.length === 0) return null;
  return (
    <section aria-label={matches.length > 0 ? "Possibly the same person's cases" : "Where the case waits"} className="object p-4 sm:p-6">
      {matches.length > 0 ? (
        <>
          <h2 className={CARD_TITLE}>Possibly the same person&apos;s cases</h2>{" "}
          <ul className="mt-2 divide-y divide-border">
            {matches.map((m) => (
              <li key={m.caseId} className="py-3">
                <Link href={`/cases/${m.caseId}`} className="link inline-flex min-h-11 items-center font-semibold" data-private>
                  {m.name}
                </Link>{" "}
                <p className="text-sm text-muted-foreground">
                  <KeepWhole>{`${m.kind}. ${formatCaseStatus(m.caseStatus, m.petitionForm)}. `}</KeepWhole>
                  {m.number ? (
                    <>
                      {"Both cases have "}
                      <span className="font-mono" data-private>{m.number}</span>
                      {"."}
                    </>
                  ) : (
                    "The same person is named on both."
                  )}
                </p>
              </li>
            ))}
          </ul>{" "}
          {found?.more ? <p className="mt-2 text-sm text-muted-foreground">Looked through your 1,000 newest cases.</p> : null}
        </>
      ) : null}{" "}
      {places.length > 0 ? (
        <div className={matches.length > 0 ? "mt-4 border-t-2 border-border pt-3" : undefined}>
          {places.map((p) => (
            <Fragment key={p.href}>
              <Link href={p.href} className="link mr-6 inline-flex min-h-11 items-center gap-1 font-semibold">
                {p.words} <ArrowRightIcon className="size-4" weight="bold" aria-hidden="true" />
              </Link>{" "}
            </Fragment>
          ))}
        </div>
      ) : null}
    </section>
  );
}
