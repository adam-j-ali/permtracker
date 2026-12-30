"use client";

import { IntentLink } from "@/components/ui/intent-link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";

import { OwnNumberLinks } from "@/components/search/OwnNumberLinks";
import { UscisReceiptForm } from "@/components/tools/UscisReceiptForm";
import { KeepWhole } from "@/components/ui/keep-whole";
import { Skeleton } from "@/components/ui/skeleton";
import { PagePicture } from "@/components/ui/page-picture";
import { QUEUED_READ_MINUTES, RECEIPT_LAST_STATUS_SHOWN } from "@/lib/uscisSample";
import { PAGE_TITLE } from "@/lib/pageTitle";

/**
 * The parts of /uscis-case-status that draw before its answer: the frame, the heading, the intro (shown only when no
 * number is in the address, as the page does), the lookup form filled with the number being looked up, and a
 * placeholder the size of the answer card when there is one. The page renders the heading and intro from here, and the
 * route's loading.tsx renders all of it, so a tap from the menu or a submitted number shows this page's outline at once,
 * and the only change a reader sees is the answer arriving, never a blank wait.
 */
export const USCIS_STATUS_FRAME = "mx-auto w-full max-w-5xl px-4 pb-12 sm:px-6 sm:pb-16";
const LINK = "font-bold underline underline-offset-2 hover:text-primary";

/** `loading`: the route's loading picture shows the title as a paragraph, so the streamed page's <h1> is the only one. */
export function UscisStatusHeading({ loading = false }: { loading?: boolean } = {}) {
  const Title = loading ? "p" : "h1";
  return (
    <>
      <PagePicture name="find" />{" "}
      <Title className={PAGE_TITLE}>Check your USCIS case status</Title>
    </>
  );
}

/**
 * One line between the heading and the box, so the box sits on a phone's first screen. It says what a receipt brings
 * here: with USCIS's keys, the status from USCIS; without them, the last status the daily sample saw.
 */
export function UscisStatusIntro({ live }: { live: boolean }) {
  return (
    <p className="mt-4 max-w-2xl text-lg leading-relaxed text-soft">
      {live ? (
        <>
          <KeepWhole>
            {"Type the receipt number from an I-797 notice to see which office issued it, what the digits mean, and"}
          </KeepWhole>{" "}
          the case&apos;s current status from USCIS.
        </>
      ) : (
        <KeepWhole>
          {"Type the receipt number from your I-797 notice to see its last status in our sample and how the cases around it are moving. We'll email you when it changes."}
        </KeepWhole>
      )}
    </p>
  );
}

/** Under the box: what happens to a number we haven't checked, and where a DOL number goes. */
export function UscisStatusAlso({ live = false }: { live?: boolean } = {}) {
  return (
    <>
      <OwnNumberLinks own="receipts" className="mt-5" />{" "}
      {live ? null : RECEIPT_LAST_STATUS_SHOWN ? (
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-soft">
          {`Not checked yours yet? Typing it adds it, and its status usually shows here within about ${QUEUED_READ_MINUTES} minutes. Only USCIS has today's answer.`}
        </p>
      ) : null}{" "}
      <p className="mt-2 max-w-2xl text-base leading-relaxed text-soft">
        <KeepWhole>{"A DOL number (G-100-…) goes on the"}</KeepWhole>{" "}
        <IntentLink href="/perm-case-status" className={LINK}>
          PERM case page
        </IntentLink>
        .
      </p>
    </>
  );
}

function typedIn(params: URLSearchParams | null): string {
  const raw = params?.get("receipt");
  return typeof raw === "string" ? raw.slice(0, 60) : "";
}

function LoadingBody({ live }: { live: boolean }) {
  const typed = typedIn(useSearchParams());
  return (
    <>
      <header>
        <UscisStatusHeading loading />{" "}
        {typed.trim() ? null : <UscisStatusIntro live={live} />}
      </header>{" "}
      <div className="mt-8 border-2 border-border bg-tint p-5 shadow-hard sm:p-6">
        <UscisReceiptForm defaultValue={typed} live={live} />
      </div>{" "}
      {typed.trim() ? null : <UscisStatusAlso live={live} />}{" "}
      {typed.trim() ? (
        <div role="status" aria-label="Looking up the receipt" className="mt-8 grid gap-3">
          <Skeleton className="h-40 border-2" />
          <Skeleton className="h-24" />
        </div>
      ) : null}
    </>
  );
}

/** The loading picture. Next prerenders a loading state with no address, so the part that reads it has its own boundary
 * whose fallback is the menu's case (no number): the heading, the intro and an empty form. */
export function UscisStatusLoading({ live }: { live: boolean }) {
  return (
    <div className={USCIS_STATUS_FRAME}>
      <div className="pt-10 sm:pt-12" />
      <Suspense
        fallback={
          <>
            <header>
              <UscisStatusHeading loading />{" "}
              <UscisStatusIntro live={live} />
            </header>{" "}
            <div className="mt-8 border-2 border-border bg-tint p-5 shadow-hard sm:p-6">
              <UscisReceiptForm defaultValue="" live={live} />
            </div>{" "}
            <UscisStatusAlso live={live} />
          </>
        }
      >
        <LoadingBody live={live} />
      </Suspense>
    </div>
  );
}
