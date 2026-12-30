"use client";

import { LinePicture } from "@/components/tools/LinePicture";
import { ShareLine } from "@/components/updates/ShareLine";
import { receiptStatusSpec } from "@/lib/shareSpecs";
import { SITE_URL } from "@/lib/constants/site";
import { IntentLink } from "@/components/ui/intent-link";
import { useEffect, useState } from "react";
import { WarningIcon } from "@phosphor-icons/react/ssr";
import { EASTERN_TIMEZONE } from "@/lib/time";
import { longDate } from "@convex/lib/months";
import { keepWhole } from "@/components/ui/keep-whole";
import { dataFetch } from "@/lib/net/dataFetch";
import { SECTION_TITLE } from "@/lib/pageTitle";

/**
 * The live half of `/uscis-case-status`: asks our own route for the receipt
 * and renders what USCIS said, or why nothing could be said.
 *
 * WHY A CLIENT FETCH AND NOT A SERVER READ. The route carries every guard
 * (length, shape, the pending flag, per-IP, the global budget), and a page
 * render that asked USCIS directly would sit outside them. The page also
 * stays honest about time: the panel says when USCIS last told us this, in
 * Eastern time, because a status without its date is a claim without one.
 *
 * NOTHING HERE IS INVENTED. Every branch below renders either USCIS's own
 * text or a sentence about why there is none.
 */

interface StatusPayload {
  receipt: string;
  status: {
    receipt: string;
    formType: string | null;
    statusText: string;
    statusDesc: string;
    submittedAt: string | null;
    modifiedAt: string | null;
    history: Array<{ date: string; text: string }>;
    seenAt: number;
    firstSeenAt: number;
    lastChangeAt: number;
  };
  source: "stored" | "live";
  stale: boolean;
  failure?: string;
  /** The answer came from USCIS's test system: the admin's demo session (src/lib/uscis/sandboxSession.ts). */
  sandbox?: boolean;
}

interface RefusalPayload {
  error: string;
  reason: string;
}

type State =
  | { kind: "loading" }
  | { kind: "ok"; data: StatusPayload }
  | { kind: "refused"; httpStatus: number; data: RefusalPayload }
  | { kind: "network" };

const ET = new Intl.DateTimeFormat("en-US", {
  timeZone: EASTERN_TIMEZONE,
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
  timeZoneName: "short",
});

/** "Sep 22, 2026, 2:00 PM EDT" from an epoch. */
function whenEt(ms: number): string {
  return ET.format(new Date(ms));
}

const USCIS_STATUS_URL = "https://egov.uscis.gov/casestatus/landing.do";

export function UscisStatusResult({ receipt }: { receipt: string }) {
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    let cancelled = false;
    setState({ kind: "loading" });
    dataFetch(`/api/uscis-case-status?receipt=${encodeURIComponent(receipt)}`, { cache: "no-store" })
      .then(async (res) => {
        const body = (await res.json().catch(() => null)) as StatusPayload | RefusalPayload | null;
        if (cancelled) return;
        if (res.ok && body && "status" in body) setState({ kind: "ok", data: body });
        else if (body && "error" in body) setState({ kind: "refused", httpStatus: res.status, data: body });
        else setState({ kind: "network" });
      })
      .catch(() => {
        if (!cancelled) setState({ kind: "network" });
      });
    return () => {
      cancelled = true;
    };
  }, [receipt]);

  if (state.kind === "loading") {
    return (
      <div
        role="status"
        aria-live="polite"
        className="bg-tint p-5 sm:p-6 border-2 shadow-hard border-border"
      >
        <p className="text-sm font-bold text-muted-foreground">
          Asking USCIS
        </p>{" "}
        <p className="mt-2 text-base text-soft">
          Checking {receipt} against USCIS&apos;s Case Status API.
        </p>
      </div>
    );
  }

  if (state.kind === "network") {
    return (
      <Refusal title="Nothing came back">
        The request to this site&apos;s own lookup route failed before USCIS was
        reached. Reload, or use{" "}
        <a target="_blank" href={USCIS_STATUS_URL} rel="noopener noreferrer" className="link">
          USCIS&apos;s own status page
        </a>
        .
      </Refusal>
    );
  }

  if (state.kind === "refused") {
    const title =
      state.data.reason === "not_staging"
        ? "Not one of USCIS's test numbers"
        : state.httpStatus === 404
        ? "USCIS has no case under that number"
        : state.httpStatus === 429
          ? "Too many lookups right now"
          : state.httpStatus === 400
            ? "Not a receipt number"
            : "USCIS couldn't be asked";
    return (
      <Refusal title={title}>
        {state.data.error}{" "}
        <a target="_blank" href={USCIS_STATUS_URL} rel="noopener noreferrer" className="link">
          USCIS&apos;s own status page
        </a>{" "}
        is the authority for any receipt.
      </Refusal>
    );
  }

  const { status, source, stale, failure, sandbox } = state.data;
  const submitted = longDate(status.submittedAt);
  const modified = longDate(status.modifiedAt);
  // The line and its picture: the form, USCIS's status words and the day. Never the receipt number.
  const share = receiptStatusSpec(status);
  const shareLine = `A USCIS ${status.formType ?? "case"}: ${status.statusText}, ${share.when}. ${SITE_URL}/uscis-case-status`;
  const shareDay = status.modifiedAt?.slice(0, 10) ?? "";

  return (
    <section aria-labelledby="uscis-result-heading" className="bg-tint">
      <div className="border-b-2 border-border p-5 sm:p-6">
        <p className="text-sm font-bold text-muted-foreground">
          {status.formType ? `${status.formType}, ` : ""}
          {status.receipt}
        </p>{" "}
        <h2 id="uscis-result-heading" className={`mt-2 ${SECTION_TITLE}`}>
          {status.statusText}
        </h2>{" "}
        {status.statusDesc ? (
          <p className="mt-3 max-w-prose text-base leading-relaxed text-soft">{status.statusDesc}</p>
        ) : null}
      </div>{" "}

      {/* A made-up case has nothing to share. */}
      {sandbox ? null : (
        <ShareLine
          quiet
          className="border-b-2 border-border p-5 sm:p-6"
          event="lookup_line_shared"
          line={shareLine}
          day={shareDay}
          picture={<LinePicture spec={share.spec} line={shareLine} file="uscis-status" event="lookup_line_shared" day={shareDay} />}
        />
      )}{" "}

      {stale ? (
        <p className="flex items-start gap-2 border-b-2 border-data-warn bg-data-warn/8 px-5 py-3 text-sm leading-relaxed text-soft sm:px-6">
          <WarningIcon className="mt-0.5 h-4 w-4 shrink-0 text-data-warn-ink" weight="fill" aria-hidden="true" />{" "}
          <span>
            <b className="font-bold text-data-warn-ink">This is our stored copy.</b> USCIS couldn&apos;t
            be asked just now ({failure ?? "unavailable"}), so the status above is as of{" "}
            {whenEt(status.seenAt)}.
          </span>
        </p>
      ) : null}

      <dl className="grid gap-x-8 gap-y-3 p-5 text-sm sm:grid-cols-2 sm:p-6">
        {submitted ? (
          <div>
            <dt className="font-bold text-muted-foreground">Received by USCIS</dt>{" "}
            <dd className="mt-1 text-base">{submitted}</dd>
          </div>
        ) : null}{" "}
        {modified ? (
          <div>
            <dt className="font-bold text-muted-foreground">Status set by USCIS</dt>{" "}
            <dd className="mt-1 text-base">{modified}</dd>
          </div>
        ) : null}{" "}
        <div>
          <dt className="font-bold text-muted-foreground">Status seen</dt>{" "}
          <dd className="mt-1 text-base">
            {whenEt(status.seenAt)}
            {source === "stored" && !stale ? " (our copy, under six hours old)" : ""}
          </dd>
        </div>{" "}
        <div>
          <dt className="font-bold text-muted-foreground">Status last changed</dt>{" "}
          <dd className="mt-1 text-base">{whenEt(status.lastChangeAt)}</dd>
        </div>
      </dl>{" "}

      {status.history.length > 0 ? (
        <div className="border-t-2 border-border p-5 sm:p-6">
          <h3 className="font-heading text-lg font-bold">History, as USCIS lists it</h3>{" "}
          <ol className="mt-3 space-y-2 text-sm">
            {status.history.map((h) => (
              <li key={`${h.date}-${h.text}`} className="flex flex-wrap gap-x-4 gap-y-1">
                <span className="font-mono text-muted-foreground">{longDate(h.date) ?? h.date}</span>{" "}
                <span>{keepWhole(h.text)}</span>{" "}
              </li>
            ))}
          </ol>
        </div>
      ) : null}{" "}

      {/* USCIS's Case Status API dates only the status (its modified date is the day the newest status was set:
          src/lib/uscis/apiHistory.ts), so an update that leaves the status alone never shows here. The person's own
          account logs those, and the reader decodes them. */}
      <div className="border-t-2 border-border p-5 sm:p-6">
        <h3 className="font-heading text-lg font-bold">What this page can&apos;t show</h3>{" "}
        <p className="mt-2 max-w-prose text-base leading-relaxed">
          Your USCIS online account also logs updates that leave the status as it is, each with a short code like FTA0.
          Paste what your account shows and see each update by date and what its code is known to mean.
        </p>{" "}
        <IntentLink href="/uscis-account-reader" className="link mt-1 inline-flex min-h-11 items-center font-semibold">
          Read your account&apos;s updates
        </IntentLink>
      </div>{" "}

      <p className="border-t-2 border-border px-5 py-3 text-sm text-muted-foreground sm:px-6">
        {sandbox ? (
          <>This answer is from USCIS&apos;s test system, about a made-up case. It isn&apos;t stored.</>
        ) : (
          <>
            USCIS&apos;s own words, from its Case Status API. Nothing on this panel is
            estimated. This lookup is stored as{" "}
            <a href="/privacy#uscis-case-status" className="link">
              the privacy policy
            </a>{" "}
            describes.{" "}
            <a target="_blank" href={USCIS_STATUS_URL} rel="noopener noreferrer" className="link">
              Check the same receipt at USCIS
            </a>
            .
          </>
        )}
      </p>
    </section>
  );
}

function Refusal({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div role="status" className="bg-tint p-5 sm:p-6 border-2 shadow-hard border-border">
      <p className="font-heading text-xl font-bold">{title}</p>{" "}
      <p className="mt-2 max-w-prose text-base leading-relaxed text-soft">{children}</p>
    </div>
  );
}
